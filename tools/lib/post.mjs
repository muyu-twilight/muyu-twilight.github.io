import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "./errors.mjs";
import { parseFrontMatter, serializePost } from "./frontmatter.mjs";
import { DRAFTS_DIR, POSTS_DIR } from "./paths.mjs";

export const POST_MAX_TITLE = 120;
export const POST_MAX_SUMMARY = 600;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;

export function parseTags(value) {
  let items;
  if (Array.isArray(value)) items = value;
  else items = String(value ?? "").split(/[,，]/);

  const seen = new Set();
  const tags = [];
  for (const item of items) {
    const tag = String(item).trim().replace(/\s+/g, " ");
    if (!tag) continue;
    if (tag.length > 40) {
      throw new AppError(`标签“${tag.slice(0, 20)}…”太长了，单个标签最多 40 个字符`);
    }
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length > 30) throw new AppError("标签数量太多了，最多 30 个");
  }
  return tags;
}

export function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function normalizeSlugInput(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function assertValidSlug(slug) {
  if (!SLUG_RE.test(slug)) {
    throw new AppError("链接别名只能包含小写英文字母、数字和连字符，长度 1–80 个字符");
  }
}

export function autoSlug(date) {
  const prefix = isValidDate(date) ? date : new Date().toISOString().slice(0, 10);
  return `${prefix}-${crypto.randomBytes(3).toString("hex")}`;
}

export function normalizeCover(raw) {
  const cover = String(raw ?? "").trim();
  if (!cover) return "";
  if (/[\u0000-\u001f\u007f\s]/.test(cover)) {
    throw new AppError("封面图地址不能包含空白或控制字符");
  }
  if (/^https?:\/\//i.test(cover)) return cover;
  if (cover.startsWith("/uploads/")) return cover;
  throw new AppError("封面图地址需为 /uploads/ 开头的本地上传地址，或 http(s) 外链");
}

export function normalizePostInput(input = {}, options = {}) {
  const title = String(input.title ?? "").trim();
  if (!title) throw new AppError("请填写文章标题");
  if (title.length > POST_MAX_TITLE) {
    throw new AppError(`文章标题太长了，最多 ${POST_MAX_TITLE} 个字符`);
  }
  if (/[\r\n]/.test(title)) throw new AppError("文章标题不能换行");

  const date = String(input.date ?? "").trim();
  if (!isValidDate(date)) throw new AppError("请填写正确的发布日期（格式：YYYY-MM-DD）");

  const category = String(input.category ?? "").trim();
  if (category.length > 40) throw new AppError("分类名称最多 40 个字符");
  if (/[\r\n]/.test(category)) throw new AppError("分类名称不能换行");

  const tags = parseTags(input.tags);
  const summary = String(input.summary ?? "").trim();
  if (summary.length > POST_MAX_SUMMARY) {
    throw new AppError(`摘要太长了，最多 ${POST_MAX_SUMMARY} 个字符`);
  }

  const cover = normalizeCover(input.cover);
  const content = String(input.content ?? "").replace(/\r\n?/g, "\n").trim();
  if (options.requireContent && !content) {
    throw new AppError("正文不能为空，写点内容再发布吧");
  }

  return {
    title,
    date,
    category,
    tags,
    summary,
    cover,
    pinned: Boolean(input.pinned),
    content
  };
}

export function postFilePath(slug, kind = "post") {
  return path.join(kind === "post" ? POSTS_DIR : DRAFTS_DIR, `${slug}.md`);
}

export function draftExists(slug) {
  return existsSync(postFilePath(slug, "draft"));
}

export function postExists(slug) {
  return existsSync(postFilePath(slug, "post"));
}

export async function writePostFile(slug, kind, post) {
  const filePath = postFilePath(slug, kind);
  await mkdir(path.dirname(filePath), { recursive: true });
  const content = serializePost(post);
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmpPath, content, "utf8");
  const { rename, rm } = await import("node:fs/promises");
  try {
    await rename(tmpPath, filePath);
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw error;
  }
  return filePath;
}

export async function readPostFile(filePath, kind) {
  const raw = await readFile(filePath, "utf8");
  const { data, body } = parseFrontMatter(raw);
  const slug = path.basename(filePath, ".md");
  let tags = [];
  try {
    tags = parseTags(data.tags);
  } catch {
    tags = [];
  }
  return {
    slug,
    kind,
    title: String(data.title ?? "").trim() || slug,
    date: isValidDate(String(data.date ?? "")) ? String(data.date) : "",
    category: String(data.category ?? "").trim(),
    tags,
    summary: String(data.summary ?? "").trim(),
    cover: String(data.cover ?? "").trim(),
    pinned: data.pinned === true,
    content: body.replace(/\r\n?/g, "\n").trim()
  };
}

async function readDirectory(directory, kind) {
  let names;
  try {
    names = await readdir(directory);
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }

  const entries = [];
  for (const name of names) {
    if (!name.toLowerCase().endsWith(".md")) continue;
    const filePath = path.join(directory, name);
    try {
      const info = await stat(filePath);
      if (!info.isFile()) continue;
    } catch {
      continue;
    }
    entries.push(await readPostFile(filePath, kind));
  }
  return entries;
}

export function sortPosts(posts) {
  return [...posts].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const byDate = String(b.date).localeCompare(String(a.date));
    if (byDate !== 0) return byDate;
    return String(a.title).localeCompare(String(b.title), "zh-Hans-CN");
  });
}

export async function listEntries() {
  const posts = await readDirectory(POSTS_DIR, "post");
  const drafts = await readDirectory(DRAFTS_DIR, "draft");

  const sortedPosts = sortPosts(posts);
  const sortedDrafts = [...drafts].sort((a, b) => {
    const byDate = String(b.date).localeCompare(String(a.date));
    if (byDate !== 0) return byDate;
    return String(a.title).localeCompare(String(b.title), "zh-Hans-CN");
  });

  return {
    posts: sortedPosts,
    drafts: sortedDrafts
  };
}

export async function generateUniqueSlug(date) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = autoSlug(date);
    if (!postExists(slug) && !draftExists(slug)) return slug;
  }
  throw new AppError("自动生成链接别名失败，请手动填写链接别名", { status: 500 });
}
