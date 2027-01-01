import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {
  clearGalleryStaging,
  getAdminState,
  deleteEntry,
  deleteFriend,
  deleteGalleryCategory,
  deleteGalleryPhoto,
  deleteGalleryStagedPhoto,
  publishAbout,
  publishPost,
  publishStagedGalleryPhotos,
  pushCurrent,
  saveDraft,
  saveFriend,
  saveGalleryCategory,
  saveGalleryPhoto,
  stageGalleryPhoto
} from "./lib/actions.mjs";
import { loadGalleryConfig, loadSiteConfig } from "./lib/config.mjs";
import { AppError } from "./lib/errors.mjs";
import { normalizePostInput } from "./lib/post.mjs";
import { ADMIN_DIR, ASSETS_DIR, DOCS_DIR, UPLOADS_DIR } from "./lib/paths.mjs";
import { buildGalleryThumbMap, renderAboutPreview, renderPostPreview } from "./lib/site.mjs";

const DEFAULT_PORT = 4400;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_GALLERY_IMAGE_BYTES = 20 * 1024 * 1024;
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const STATIC_ROUTES = new Map([
  ["/", path.join(ADMIN_DIR, "index.html")],
  ["/admin.css", path.join(ADMIN_DIR, "admin.css")],
  ["/admin.js", path.join(ADMIN_DIR, "admin.js")],
  ["/assets/site.css", path.join(ASSETS_DIR, "site.css")],
  ["/assets/site.js", path.join(ASSETS_DIR, "site.js")],
  ["/assets/friends.js", path.join(ASSETS_DIR, "friends.js")]
]);

function parsePort() {
  const raw = process.env.PORT ?? String(DEFAULT_PORT);
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT 必须是 1–65535 之间的整数");
  }
  return port;
}

const PORT = parsePort();
const OPEN_BROWSER = process.argv.includes("--open");
let mutationQueue = Promise.resolve();

function runMutation(task) {
  const result = mutationQueue.then(task, task);
  mutationQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

function sendText(res, status, text, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(text);
}

async function sendFile(req, res, filePath) {
  let info;
  try {
    info = await stat(filePath);
  } catch {
    sendText(res, 404, "Not Found");
    return;
  }
  if (!info.isFile()) {
    sendText(res, 404, "Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const body = await readFile(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  if (req.method === "HEAD") res.end();
  else res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) {
        settled = true;
        reject(new AppError("请求内容过大", { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

async function readJsonBody(req) {
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    throw new AppError("请求格式必须是 JSON", { status: 415 });
  }
  const length = Number(req.headers["content-length"] || 0);
  if (length > MAX_JSON_BYTES) throw new AppError("请求内容过大", { status: 413 });
  const buffer = await readBody(req, MAX_JSON_BYTES);
  if (!buffer.length) return {};
  try {
    const parsed = JSON.parse(buffer.toString("utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    return parsed;
  } catch {
    throw new AppError("请求 JSON 格式不正确", { status: 400 });
  }
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : 80;
    return parsed.protocol === "http:" && (host === "127.0.0.1" || host === "localhost") && port === PORT;
  } catch {
    return false;
  }
}

function detectImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  const ascii = buffer.subarray(0, 12).toString("ascii");
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "gif";
  if (ascii.slice(0, 4) === "RIFF" && ascii.slice(8, 12) === "WEBP") return "webp";
  return null;
}

async function handleUpload(req, res, options = {}) {
  const maxBytes = options.maxBytes || MAX_IMAGE_BYTES;
  const limitMessage = options.limitMessage || "图片不能超过 10 MB";
  const thumbnail = options.thumbnail === true;
  const length = Number(req.headers["content-length"] || 0);
  if (length > maxBytes) {
    throw new AppError(limitMessage, { status: 413 });
  }
  const buffer = await readBody(req, maxBytes);
  if (!buffer.length) throw new AppError("没有收到图片内容");
  if (buffer.length > maxBytes) throw new AppError(limitMessage, { status: 413 });

  const extension = detectImage(buffer);
  if (!extension) {
    throw new AppError("目前只支持 PNG、JPG、GIF、WebP 图片");
  }

  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const fileName = `${crypto.randomBytes(8).toString("hex")}${thumbnail ? ".thumb" : ""}.${extension}`;
  const directory = path.join(UPLOADS_DIR, year, month);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, fileName), buffer);

  let originalName = "";
  try {
    originalName = decodeURIComponent(String(req.headers["x-file-name"] || ""));
  } catch {
    originalName = "";
  }

  return {
    ok: true,
    url: `/uploads/${year}/${month}/${fileName}`,
    name: originalName,
    size: buffer.length,
    message: thumbnail
      ? "缩略图已上传到本机。"
      : options.message || "图片已上传到本机。发布内容后才会随内容一起推送到远端。"
  };
}

async function handleStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendText(res, 405, "Method Not Allowed");
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204, { "Cache-Control": "no-store" });
    res.end();
    return;
  }

  if (STATIC_ROUTES.has(pathname)) {
    await sendFile(req, res, STATIC_ROUTES.get(pathname));
    return;
  }

  if (pathname.startsWith("/uploads/")) {
    const relative = pathname.slice("/uploads/".length);
    const roots = [path.resolve(DOCS_DIR, "uploads"), path.resolve(UPLOADS_DIR)];
    const candidates = [];
    for (const root of roots) {
      const resolved = path.resolve(root, relative);
      if (resolved === root || !resolved.startsWith(`${root}${path.sep}`)) {
        sendText(res, 403, "Forbidden");
        return;
      }
      candidates.push(resolved);
    }
    for (const candidate of candidates) {
      let info;
      try {
        info = await stat(candidate);
      } catch {
        continue;
      }
      if (!info.isFile()) continue;
      await sendFile(req, res, candidate);
      return;
    }
    sendText(res, 404, "Not Found");
    return;
  }

  sendText(res, 404, "Not Found");
}

async function handleApiPost(req, res, pathname) {
  if (!isSameOrigin(req)) {
    throw new AppError("只允许来自本机写作页面的请求", { status: 403 });
  }

  if (pathname === "/api/upload") {
    const result = await handleUpload(req, res);
    sendJson(res, 200, result);
    return;
  }
  if (pathname === "/api/gallery/upload") {
    const thumbnail = String(req.headers["x-upload-purpose"] || "").toLowerCase() === "thumbnail";
    const result = await handleUpload(req, res, {
      maxBytes: MAX_GALLERY_IMAGE_BYTES,
      limitMessage: "图库图片不能超过 20 MB",
      thumbnail,
      message: "图库原图已上传到本机。保存图片信息后才会推送到远端。"
    });
    sendJson(res, 200, result);
    return;
  }

  const body = await readJsonBody(req);
  switch (pathname) {
    case "/api/preview": {
      const site = await loadSiteConfig();
      if (body.type === "about") {
        const html = renderAboutPreview(String(body.content ?? ""), site);
        sendJson(res, 200, { ok: true, html });
        return;
      }
      const post = normalizePostInput(body, { requireContent: false });
      const gallery = await loadGalleryConfig();
      const html = renderPostPreview(post, site, buildGalleryThumbMap(gallery));
      sendJson(res, 200, { ok: true, html });
      return;
    }
    case "/api/draft": {
      const result = await runMutation(() => saveDraft(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/publish": {
      const result = await runMutation(() => publishPost(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/delete": {
      const result = await runMutation(() => deleteEntry(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/about": {
      const result = await runMutation(() => publishAbout(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/friend": {
      const result = await runMutation(() => saveFriend(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/friend/delete": {
      const result = await runMutation(() => deleteFriend(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/category": {
      const result = await runMutation(() => saveGalleryCategory(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/category/delete": {
      const result = await runMutation(() => deleteGalleryCategory(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery": {
      const result = await runMutation(() => saveGalleryPhoto(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/delete": {
      const result = await runMutation(() => deleteGalleryPhoto(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/staging": {
      const result = await runMutation(() => stageGalleryPhoto(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/staging/delete": {
      const result = await runMutation(() => deleteGalleryStagedPhoto(body));
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/staging/clear": {
      const result = await runMutation(() => clearGalleryStaging());
      sendJson(res, 200, result);
      return;
    }
    case "/api/gallery/staging/publish": {
      const result = await runMutation(() => publishStagedGalleryPhotos());
      sendJson(res, 200, result);
      return;
    }
    case "/api/push": {
      const result = await runMutation(() => pushCurrent());
      sendJson(res, 200, { ok: true, ...result });
      return;
    }
    default:
      throw new AppError("接口不存在", { status: 404 });
  }
}

async function handleRequest(req, res) {
  let url;
  let pathname;
  try {
    url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendText(res, 400, "Bad Request");
    return;
  }

  if (req.method === "GET" && pathname === "/api/state") {
    sendJson(res, 200, await getAdminState());
    return;
  }

  if (req.method === "POST" && pathname.startsWith("/api/")) {
    await handleApiPost(req, res, pathname);
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    await handleStatic(req, res, pathname);
    return;
  }

  sendText(res, 405, "Method Not Allowed");
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    const isAppError = error instanceof AppError;
    if (!isAppError) console.error(error);
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = isAppError ? error.status : 500;
    const payload = {
      ...(isAppError ? error.extra || {} : {}),
      ok: false,
      error: isAppError ? error.message : "服务器内部错误",
      detail: isAppError ? error.detail || "" : error instanceof Error ? error.message : String(error),
      stage: isAppError ? error.stage || "" : "server"
    };
    if (isAppError && error.extra && typeof error.extra.committed === "boolean") {
      payload.committed = error.extra.committed;
    }
    sendJson(res, status, payload);
  });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`端口 ${PORT} 已被占用，请设置其他端口后重试，例如：$env:PORT=4500; npm run admin`);
  } else {
    console.error("本地写作台启动失败：", error.message);
  }
  process.exitCode = 1;
});

function openBrowser(url) {
  try {
    let command;
    let args;
    if (process.platform === "win32") {
      command = "cmd";
      args = ["/c", "start", "", url];
    } else if (process.platform === "darwin") {
      command = "open";
      args = [url];
    } else {
      command = "xdg-open";
      args = [url];
    }
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => console.warn(`无法自动打开浏览器，请手动访问：${url}`));
    child.unref();
  } catch {
    console.warn(`无法自动打开浏览器，请手动访问：${url}`);
  }
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`暮余的个人博客 · 本地写作台已启动：http://127.0.0.1:${PORT}`);
  console.log("仅本机可访问，按 Ctrl+C 停止。");
  if (OPEN_BROWSER) {
    openBrowser(`http://127.0.0.1:${PORT}/`);
  }
  if (!existsSync(STATIC_ROUTES.get("/"))) {
    console.warn("警告：没有找到 tools/admin/index.html");
  }
});
