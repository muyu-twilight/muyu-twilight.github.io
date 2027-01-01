import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  absoluteUrl,
  loadFriendsConfig,
  loadGalleryConfig,
  loadSiteConfig,
  readAbout,
  sortGalleryPhotos,
  writeAbout
} from "./config.mjs";
import { AppError } from "./errors.mjs";
import { getRepoInfo, pushCurrentHead, stageCommitAndPush } from "./git.mjs";
import { DOCS_DIR, FRIENDS_FILE, GALLERY_FILE, GALLERY_STAGING_FILE, UPLOADS_DIR } from "./paths.mjs";
import {
  assertValidSlug,
  draftExists,
  generateUniqueSlug,
  isValidDate,
  listEntries,
  normalizePostInput,
  normalizeSlugInput,
  parseTags,
  postExists,
  postFilePath,
  readPostFile,
  writePostFile
} from "./post.mjs";
import { buildSite, extractUploadRefs } from "./site.mjs";

async function resolveNewSlug(rawSlug, date) {
  const raw = String(rawSlug ?? "").trim();
  if (!raw) return generateUniqueSlug(date);
  const slug = normalizeSlugInput(raw);
  if (!slug) {
    throw new AppError("链接别名只能包含英文字母、数字和连字符；留空则会自动生成");
  }
  if (slug.length > 80) throw new AppError("链接别名最多 80 个字符");
  assertValidSlug(slug);
  if (postExists(slug) || draftExists(slug)) {
    throw new AppError(`链接别名“${slug}”已被使用，请换一个，或者留空自动生成`, { status: 409 });
  }
  return slug;
}

function localUploadExists(url) {
  const relative = String(url).slice("/uploads/".length);
  for (const root of [UPLOADS_DIR, path.join(DOCS_DIR, "uploads")]) {
    const rootPath = path.resolve(root);
    const candidate = path.resolve(rootPath, relative);
    if (candidate !== rootPath && !candidate.startsWith(`${rootPath}${path.sep}`)) continue;
    if (existsSync(candidate)) return true;
  }
  return false;
}

async function rollbackFile(filePath, previousContent) {
  try {
    if (previousContent === null) await rm(filePath, { force: true });
    else await writeFile(filePath, previousContent, "utf8");
  } catch {
    // 回滚失败时保留原始错误；错误信息里会说明本地文件可能处于中间状态
  }
}

async function wrapBuildError(error) {
  if (error instanceof AppError) return error;
  return new AppError("生成站点失败，已恢复文章文件。请查看详细信息。", {
    status: 500,
    stage: "build",
    detail: error instanceof Error ? error.message : String(error)
  });
}

function attachSlug(error, slug, extra = {}) {
  if (error instanceof AppError) {
    error.extra = { ...error.extra, ...extra, slug };
  }
  return error;
}

export async function getAdminState() {
  const [entries, about, site, repo, friends, gallery, galleryStaging] = await Promise.all([
    listEntries(),
    readAbout(),
    loadSiteConfig(),
    getRepoInfo(),
    loadFriendsConfig(),
    loadGalleryConfig(),
    readGalleryStaging()
  ]);
  return {
    site,
    about: { content: about },
    entries,
    repo,
    friends,
    gallery,
    galleryStaging
  };
}

export async function saveDraft(input = {}) {
  const fields = normalizePostInput(input, { requireContent: false });
  const originalSlug = String(input.originalSlug ?? "").trim();
  let slug;

  if (originalSlug) {
    assertValidSlug(originalSlug);
    if (!draftExists(originalSlug)) {
      throw new AppError("找不到这篇草稿，它可能已经被删除或发布", { status: 404 });
    }
    if (postExists(originalSlug)) {
      throw new AppError("已发布文章与这篇草稿同名，请先处理冲突", { status: 409 });
    }
    slug = originalSlug;
  } else {
    slug = await resolveNewSlug(input.slug, fields.date);
  }

  await writePostFile(slug, "draft", fields);
  return {
    slug,
    mode: "draft",
    message: "草稿已保存到本机，尚未发布，也不会推送到远端。"
  };
}

export async function publishPost(input = {}) {
  const mode = String(input.mode ?? "new");
  if (!["new", "draft", "post"].includes(mode)) {
    throw new AppError("未知的发布模式");
  }

  const fields = normalizePostInput(input, { requireContent: true });
  let slug;
  let draftSource = null;
  let draftRaw = null;
  let targetPath;
  let previousTarget = null;

  if (mode === "new") {
    slug = await resolveNewSlug(input.slug, fields.date);
    targetPath = postFilePath(slug, "post");
  } else {
    const originalSlug = String(input.originalSlug ?? input.slug ?? "").trim();
    if (!originalSlug) throw new AppError("缺少文章链接别名");
    assertValidSlug(originalSlug);
    slug = originalSlug;
    targetPath = postFilePath(slug, "post");

    if (mode === "draft") {
      draftSource = postFilePath(slug, "draft");
      if (!draftExists(slug)) {
        throw new AppError("找不到这篇草稿，它可能已经被删除或发布", { status: 404 });
      }
      if (postExists(slug)) {
        throw new AppError(`已存在同名的已发布文章“${slug}”，请先处理冲突`, { status: 409 });
      }
      draftRaw = await readFile(draftSource, "utf8");
    } else {
      if (!postExists(slug)) {
        throw new AppError("找不到这篇已发布文章，它可能已经被删除", { status: 404 });
      }
      previousTarget = await readFile(targetPath, "utf8");
    }
  }

  let build;
  try {
    await writePostFile(slug, "post", fields);
    if (draftSource) await rm(draftSource, { force: true });
    build = await buildSite();
  } catch (error) {
    await rollbackFile(targetPath, previousTarget);
    if (draftSource && draftRaw !== null) {
      await rollbackFile(draftSource, draftRaw);
    }
    throw await wrapBuildError(error);
  }

  const message =
    mode === "draft" ? `post: 发布 ${fields.title}` : mode === "new" ? `post: 新增 ${fields.title}` : `post: 更新 ${fields.title}`;

  let git;
  try {
    git = await stageCommitAndPush({
      paths: [`content/posts/${slug}.md`, "docs"],
      message
    });
  } catch (error) {
    throw attachSlug(error, slug);
  }

  const site = await loadSiteConfig();
  let messageText = "文章已生成并推送到 GitHub，GitHub Pages 会在稍后更新。";
  if (!git.committed) messageText = "内容没有变化，未产生新的提交。";
  else if (!git.pushed) messageText = "文章已在本地生成并提交。";

  return {
    ok: true,
    slug,
    mode: "post",
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    url: absoluteUrl(site, `/posts/${slug}/`),
    message: messageText,
    warnings: build.warnings,
    detail: git.output
  };
}

export async function deleteEntry(input = {}) {
  const kind = String(input.kind ?? "");
  const slug = String(input.slug ?? "").trim();
  if (!["post", "draft"].includes(kind)) throw new AppError("未知的删除类型");
  if (!slug) throw new AppError("缺少要删除的文章标识");
  assertValidSlug(slug);

  if (kind === "draft") {
    if (!draftExists(slug)) throw new AppError("找不到这篇草稿", { status: 404 });
    await rm(postFilePath(slug, "draft"), { force: true });
    return { ok: true, kind, slug, message: "草稿已从本机删除。" };
  }

  if (!postExists(slug)) throw new AppError("找不到这篇已发布文章", { status: 404 });
  const filePath = postFilePath(slug, "post");
  const previousTarget = await readFile(filePath, "utf8");
  let title = slug;
  try {
    title = (await readPostFile(filePath, "post")).title;
  } catch {
    // 标题只用于提交信息
  }

  let build;
  try {
    await rm(filePath, { force: true });
    build = await buildSite();
  } catch (error) {
    await rollbackFile(filePath, previousTarget);
    throw await wrapBuildError(error);
  }

  let git;
  try {
    git = await stageCommitAndPush({
      paths: [`content/posts/${slug}.md`, "docs"],
      message: `post: 删除 ${title}`
    });
  } catch (error) {
    throw attachSlug(error, slug, { deleted: true });
  }

  return {
    ok: true,
    kind,
    slug,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed ? "文章已删除并推送到 GitHub，线上页面稍后会消失。" : "内容没有变化，未产生新的提交。",
    detail: git.output
  };
}

export async function publishAbout(input = {}) {
  const content = String(input.content ?? "").replace(/\r\n?/g, "\n").trim();
  const previous = await readAbout();

  let build;
  try {
    await writeAbout(content);
    build = await buildSite();
  } catch (error) {
    await writeAbout(previous);
    throw await wrapBuildError(error);
  }

  try {
    const git = await stageCommitAndPush({
      paths: ["content/about.md", "docs"],
      message: "about: 更新关于页"
    });
    return {
      ok: true,
      content,
      committed: git.committed,
      pushed: git.pushed,
      commit: git.commit,
      message: git.committed ? "关于页已更新并推送到 GitHub。" : "内容没有变化，未产生新的提交。",
      detail: git.output
    };
  } catch (error) {
    throw error;
  }
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeFriendInput(input = {}) {
  const name = String(input.name ?? "").trim();
  if (!name) throw new AppError("请填写友链名称");
  if (name.length > 60) throw new AppError("友链名称最多 60 个字符");
  if (/[\r\n]/.test(name)) throw new AppError("友链名称不能换行");

  const url = String(input.url ?? "").trim();
  if (!url) throw new AppError("请填写友链地址");
  if (url.length > 300) throw new AppError("友链地址最多 300 个字符");
  if (!isHttpUrl(url)) throw new AppError("友链地址需要以 http:// 或 https:// 开头");

  const avatar = String(input.avatar ?? "").trim();
  if (avatar.length > 300) throw new AppError("头像地址最多 300 个字符");
  const localAvatar = (avatar.startsWith("/assets/") || avatar.startsWith("/uploads/")) && !avatar.includes("..");
  if (avatar && !isHttpUrl(avatar) && !localAvatar) {
    throw new AppError("头像地址需要以 http:// 或 https:// 开头，或填写站内 /assets/、/uploads/ 路径");
  }

  const description = String(input.description ?? "").trim();
  if (!description) throw new AppError("请填写友链简介");
  if (description.length > 200) throw new AppError("友链简介最多 200 个字符");
  if (/[\r\n]/.test(description)) throw new AppError("友链简介不能换行");

  return { name, url, avatar, description };
}

async function writeFriendsConfig(config) {
  const content = `${JSON.stringify({ repository: config.repository, friends: config.friends }, null, 2)}\n`;
  await writeFile(FRIENDS_FILE, content, "utf8");
}

export async function saveFriend(input = {}) {
  const fields = normalizeFriendInput(input);
  const config = await loadFriendsConfig();
  const friends = config.friends.map((friend) => ({ ...friend }));

  const rawIndex = input.originalIndex ?? input.index;
  let editingIndex = null;
  if (rawIndex !== undefined && rawIndex !== null && rawIndex !== "") {
    editingIndex = Number(rawIndex);
    if (!Number.isInteger(editingIndex) || editingIndex < 0 || editingIndex >= friends.length) {
      throw new AppError("找不到要编辑的友链", { status: 404 });
    }
  }

  const duplicateIndex = friends.findIndex(
    (friend, index) => index !== editingIndex && friend.url.toLowerCase() === fields.url.toLowerCase()
  );
  if (duplicateIndex !== -1) {
    throw new AppError("这个站点地址已经在友链列表中了", { status: 409 });
  }

  let previousRaw = null;
  try {
    previousRaw = await readFile(FRIENDS_FILE, "utf8");
  } catch {
    previousRaw = null;
  }

  const nextFriends = [...friends];
  if (editingIndex === null) nextFriends.push(fields);
  else nextFriends[editingIndex] = fields;
  const nextConfig = { repository: config.repository, friends: nextFriends };

  let build;
  try {
    await writeFriendsConfig(nextConfig);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(FRIENDS_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  const gitMessage = editingIndex === null ? `添加友链：${fields.name}` : `更新友链：${fields.name}`;
  let git;
  try {
    git = await stageCommitAndPush({
      paths: ["content/friends.json", "docs"],
      message: gitMessage
    });
  } catch (error) {
    throw error;
  }

  const verb = editingIndex === null ? "友链已添加" : "友链已更新";
  const message = git.committed ? `${verb}并推送到 GitHub。` : "内容没有变化，未产生新的提交。";
  return {
    ok: true,
    friends: nextFriends,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message,
    detail: git.output,
    warnings: build.warnings
  };
}

export async function deleteFriend(input = {}) {
  const index = Number(input.index);
  const config = await loadFriendsConfig();
  const friends = config.friends.map((friend) => ({ ...friend }));
  if (!Number.isInteger(index) || index < 0 || index >= friends.length) {
    throw new AppError("找不到要删除的友链", { status: 404 });
  }
  const [removed] = friends.splice(index, 1);

  let previousRaw = null;
  try {
    previousRaw = await readFile(FRIENDS_FILE, "utf8");
  } catch {
    previousRaw = null;
  }

  const nextConfig = { repository: config.repository, friends };
  let build;
  try {
    await writeFriendsConfig(nextConfig);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(FRIENDS_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  let git;
  try {
    git = await stageCommitAndPush({
      paths: ["content/friends.json", "docs"],
      message: `删除友链：${removed.name}`
    });
  } catch (error) {
    throw error;
  }

  const message = git.committed ? `已删除友链「${removed.name}」并推送到 GitHub。` : "内容没有变化，未产生新的提交。";
  return {
    ok: true,
    friends,
    removed,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message,
    detail: git.output
  };
}

function normalizeGalleryCategoryName(value) {
  const raw = String(value ?? "");
  if (/[\r\n]/.test(raw)) throw new AppError("分类名称不能换行");
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) throw new AppError("请填写分类名称");
  if (name.length > 40) throw new AppError("分类名称最多 40 个字符");
  return name;
}

function normalizeGalleryImageUrl(value) {
  const url = String(value ?? "").trim();
  if (!url) throw new AppError("请先上传图片，或填写图片地址");
  if (url.length > 500) throw new AppError("图片地址最多 500 个字符");
  if (/[\u0000-\u001f\u007f\s]/.test(url)) throw new AppError("图片地址不能包含空白或控制字符");
  if (/^https?:\/\//i.test(url)) {
    if (!isHttpUrl(url)) throw new AppError("图片地址需要是有效的 http:// 或 https:// 地址");
    return url;
  }
  if (url.startsWith("/uploads/") && !url.includes("..")) {
    if (!localUploadExists(url)) {
      throw new AppError("找不到这张本地图片，请重新上传或检查图片地址");
    }
    return url;
  }
  throw new AppError("图片地址需为 /uploads/ 开头的本地上传地址，或 http(s) 外链");
}

function normalizeGalleryThumbUrl(value, originalUrl) {
  const url = String(value ?? "").trim();
  if (!url || url === originalUrl) return "";
  if (url.length > 500) throw new AppError("缩略图地址最多 500 个字符");
  if (/[\u0000-\u001f\u007f\s]/.test(url)) throw new AppError("缩略图地址不能包含空白或控制字符");
  if (url.startsWith("/uploads/") && !url.includes("..")) {
    if (!localUploadExists(url)) {
      throw new AppError("找不到这张缩略图，请重新上传图片");
    }
    return url;
  }
  throw new AppError("缩略图地址需为 /uploads/ 开头的本地上传地址");
}

function normalizeGalleryPhotoInput(input = {}) {
  const url = normalizeGalleryImageUrl(input.url);
  const thumb = normalizeGalleryThumbUrl(input.thumb, url);
  const category = normalizeGalleryCategoryName(input.category);
  const tags = parseTags(input.tags);

  const description = String(input.description ?? "").replace(/\r\n?/g, "\n").trim();
  if (description.length > 300) throw new AppError("图片描述最多 300 个字符");

  const date = String(input.date ?? "").trim();
  if (date && !isValidDate(date)) throw new AppError("请填写正确的图片日期（格式：YYYY-MM-DD）");

  return { url, thumb, description, tags, category, date };
}

function galleryPhotoLabel(photo = {}) {
  const tags = Array.isArray(photo.tags) ? photo.tags : [];
  if (tags.length) {
    const label = tags.slice(0, 3).join("、");
    return tags.length > 3 ? `${label}…` : label;
  }
  return photo.category || "未命名图片";
}

async function writeGalleryConfig(config) {
  const content = `${JSON.stringify({ categories: config.categories, photos: config.photos }, null, 2)}\n`;
  await writeFile(GALLERY_FILE, content, "utf8");
}

async function readFileOrNull(filePath) {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

async function readGalleryStaging() {
  const raw = await readFileOrNull(GALLERY_STAGING_FILE);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    const items = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.photos) ? parsed.photos : [];
    return items
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        url: String(item.url ?? "").trim(),
        thumb: String(item.thumb ?? "").trim(),
        description: String(item.description ?? "").trim(),
        tags: Array.isArray(item.tags) ? item.tags.map((tag) => String(tag).trim()).filter(Boolean) : [],
        category: String(item.category ?? "").trim(),
        date: String(item.date ?? "").trim()
      }))
      .filter((item) => item.url && item.category);
  } catch {
    return [];
  }
}

async function writeGalleryStaging(photos) {
  if (!Array.isArray(photos) || !photos.length) {
    await rm(GALLERY_STAGING_FILE, { force: true });
    return;
  }
  const content = `${JSON.stringify({ photos }, null, 2)}\n`;
  await writeFile(GALLERY_STAGING_FILE, content, "utf8");
}

async function collectReferencedUploadUrls() {
  const refs = new Set();
  const add = (value) => {
    const url = String(value ?? "").trim();
    if (url.startsWith("/uploads/") && !url.includes("..")) refs.add(url);
  };
  const [gallery, staging, entries, about, site, friends] = await Promise.all([
    loadGalleryConfig(),
    readGalleryStaging(),
    listEntries(),
    readAbout(),
    loadSiteConfig(),
    loadFriendsConfig()
  ]);
  for (const photo of [...gallery.photos, ...staging]) {
    add(photo.url);
    add(photo.thumb);
  }
  for (const entry of [...entries.posts, ...entries.drafts]) {
    add(entry.cover);
    for (const ref of extractUploadRefs(entry.content)) refs.add(ref);
  }
  for (const ref of extractUploadRefs(about)) refs.add(ref);
  add(site.avatar);
  for (const friend of friends.friends) add(friend.avatar);
  return refs;
}

async function removeUnusedStagedUploads(photos) {
  const candidates = new Set();
  for (const photo of photos) {
    for (const value of [photo && photo.url, photo && photo.thumb]) {
      const url = String(value ?? "").trim();
      if (url.startsWith("/uploads/") && !url.includes("..")) candidates.add(url);
    }
  }
  if (!candidates.size) return;

  const referenced = await collectReferencedUploadUrls();
  const root = path.resolve(UPLOADS_DIR);
  for (const url of candidates) {
    if (referenced.has(url)) continue;
    const target = path.resolve(root, url.slice("/uploads/".length));
    if (!target.startsWith(`${root}${path.sep}`)) continue;
    await rm(target, { force: true }).catch(() => {});
  }
}

export async function saveGalleryCategory(input = {}) {
  const name = normalizeGalleryCategoryName(input.name);
  const originalName = String(input.originalName ?? "").trim();
  const config = await loadGalleryConfig();
  const categories = [...config.categories];
  const photos = config.photos.map((photo) => ({ ...photo }));

  let editingIndex = -1;
  if (originalName) {
    editingIndex = categories.indexOf(originalName);
    if (editingIndex === -1) {
      throw new AppError("找不到要重命名的分类，它可能已经被删除", { status: 404 });
    }
  }

  const duplicate = categories.findIndex(
    (category, index) => index !== editingIndex && category.toLowerCase() === name.toLowerCase()
  );
  if (duplicate !== -1) throw new AppError("已经存在同名分类，请换一个名称", { status: 409 });

  if (editingIndex !== -1 && categories[editingIndex] === name) {
    return {
      ok: true,
      gallery: { categories, photos },
      committed: false,
      pushed: false,
      commit: "",
      message: "内容没有变化，未产生新的提交。",
      detail: "",
      warnings: []
    };
  }

  const editing = editingIndex !== -1;
  const previousCategoryName = editing ? categories[editingIndex] : "";
  if (editingIndex === -1) {
    categories.push(name);
  } else {
    categories[editingIndex] = name;
    for (const photo of photos) {
      if (photo.category === previousCategoryName) photo.category = name;
    }
  }
  const stagedPhotos = await readGalleryStaging();
  const nextStagedPhotos = editing
    ? stagedPhotos.map((photo) => (photo.category === previousCategoryName ? { ...photo, category: name } : photo))
    : stagedPhotos;

  const previousRaw = await readFileOrNull(GALLERY_FILE);
  const previousStagingRaw = await readFileOrNull(GALLERY_STAGING_FILE);
  const nextGallery = { categories, photos };
  let build;
  try {
    await writeGalleryConfig(nextGallery);
    if (editing) await writeGalleryStaging(nextStagedPhotos);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(GALLERY_FILE, previousRaw);
    if (editing) await rollbackFile(GALLERY_STAGING_FILE, previousStagingRaw);
    throw await wrapBuildError(error);
  }

  const git = await stageCommitAndPush({
    paths: ["content/gallery.json", "docs"],
    message: editing ? `更新图库分类：${name}` : `添加图库分类：${name}`
  });

  return {
    ok: true,
    gallery: nextGallery,
    galleryStaging: nextStagedPhotos,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed
      ? editing
        ? `图库分类“${name}”已重命名并更新全部关联图片。`
        : `图库分类“${name}”已添加并推送。`
      : "内容没有变化，未产生新的提交。",
    detail: git.output,
    warnings: build.warnings
  };
}

export async function deleteGalleryCategory(input = {}) {
  const name = normalizeGalleryCategoryName(input.name);
  const config = await loadGalleryConfig();
  const index = config.categories.indexOf(name);
  if (index === -1) {
    throw new AppError("找不到要删除的分类，它可能已经被删除", { status: 404 });
  }
  const photoCount = config.photos.filter((photo) => photo.category === name).length;
  const stagedPhotos = await readGalleryStaging();
  const stagedCount = stagedPhotos.filter((photo) => photo.category === name).length;
  if (photoCount > 0 || stagedCount > 0) {
    const message =
      stagedCount > 0
        ? `分类“${name}”下还有 ${photoCount > 0 ? `${photoCount} 张图片和 ` : ""}${stagedCount} 张暂存图片，请先移动或移除这些图片`
        : `分类“${name}”下还有 ${photoCount} 张图片，请先移动或删除这些图片`;
    throw new AppError(message, { status: 409 });
  }

  const categories = config.categories.filter((_, categoryIndex) => categoryIndex !== index);
  const photos = config.photos.map((photo) => ({ ...photo }));
  const previousRaw = await readFileOrNull(GALLERY_FILE);
  const nextGallery = { categories, photos };
  let build;
  try {
    await writeGalleryConfig(nextGallery);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(GALLERY_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  const git = await stageCommitAndPush({
    paths: ["content/gallery.json", "docs"],
    message: `删除图库分类：${name}`
  });

  return {
    ok: true,
    gallery: nextGallery,
    removed: name,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed ? `图库分类“${name}”已删除并推送。` : "内容没有变化，未产生新的提交。",
    detail: git.output
  };
}

export async function saveGalleryPhoto(input = {}) {
  const fields = normalizeGalleryPhotoInput(input);
  const config = await loadGalleryConfig();
  if (!config.categories.includes(fields.category)) {
    throw new AppError("所选分类已不存在，请刷新后重新选择分类", { status: 409 });
  }
  const photos = config.photos.map((photo) => ({ ...photo }));

  const rawIndex = input.originalIndex ?? input.index;
  let editingIndex = null;
  if (rawIndex !== undefined && rawIndex !== null && rawIndex !== "") {
    editingIndex = Number(rawIndex);
    if (!Number.isInteger(editingIndex) || editingIndex < 0 || editingIndex >= photos.length) {
      throw new AppError("找不到要编辑的图库图片", { status: 404 });
    }
  }

  let nextPhotos = [...photos];
  if (editingIndex === null) nextPhotos.push(fields);
  else nextPhotos[editingIndex] = fields;
  nextPhotos = sortGalleryPhotos(nextPhotos);
  const previousRaw = await readFileOrNull(GALLERY_FILE);
  const nextGallery = { categories: [...config.categories], photos: nextPhotos };

  let build;
  try {
    await writeGalleryConfig(nextGallery);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(GALLERY_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  const editing = editingIndex !== null;
  const displayName = galleryPhotoLabel(fields);
  const git = await stageCommitAndPush({
    paths: ["content/gallery.json", "docs"],
    message: editing ? `更新图库图片：${displayName}` : `添加图库图片：${displayName}`
  });

  return {
    ok: true,
    gallery: nextGallery,
    photo: fields,
    index: nextPhotos.indexOf(fields),
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed
      ? editing
        ? `图库图片“${displayName}”已更新并推送。`
        : `图库图片“${displayName}”已添加并推送。`
      : "内容没有变化，未产生新的提交。",
    detail: git.output,
    warnings: build.warnings
  };
}

export async function deleteGalleryPhoto(input = {}) {
  const index = Number(input.index);
  const config = await loadGalleryConfig();
  const photos = config.photos.map((photo) => ({ ...photo }));
  if (!Number.isInteger(index) || index < 0 || index >= photos.length) {
    throw new AppError("找不到要删除的图库图片", { status: 404 });
  }
  const [removed] = photos.splice(index, 1);

  const previousRaw = await readFileOrNull(GALLERY_FILE);
  const nextGallery = { categories: [...config.categories], photos };
  let build;
  try {
    await writeGalleryConfig(nextGallery);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(GALLERY_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  const displayName = galleryPhotoLabel(removed);
  const git = await stageCommitAndPush({
    paths: ["content/gallery.json", "docs"],
    message: `删除图库图片：${displayName}`
  });

  return {
    ok: true,
    gallery: nextGallery,
    removed,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed
      ? `图库图片“${displayName}”已从图库删除并推送。`
      : "内容没有变化，未产生新的提交。",
    detail: git.output
  };
}

export async function stageGalleryPhoto(input = {}) {
  const fields = normalizeGalleryPhotoInput(input);
  const config = await loadGalleryConfig();
  if (!config.categories.includes(fields.category)) {
    throw new AppError("所选分类已不存在，请刷新后重新选择分类", { status: 409 });
  }
  const staged = await readGalleryStaging();

  const rawIndex = input.index ?? input.originalIndex;
  let index = null;
  let previousStaged = null;
  if (rawIndex !== undefined && rawIndex !== null && rawIndex !== "") {
    index = Number(rawIndex);
    if (!Number.isInteger(index) || index < 0 || index >= staged.length) {
      throw new AppError("找不到要编辑的暂存图片，它可能已经被移除", { status: 404 });
    }
    previousStaged = staged[index];
    staged[index] = fields;
  } else {
    staged.push(fields);
    index = staged.length - 1;
  }

  await writeGalleryStaging(staged);
  if (previousStaged) await removeUnusedStagedUploads([previousStaged]);
  return {
    ok: true,
    galleryStaging: staged,
    staged: fields,
    index,
    message: "图片已保存到暂存区。"
  };
}

export async function deleteGalleryStagedPhoto(input = {}) {
  const index = Number(input.index);
  const staged = await readGalleryStaging();
  if (!Number.isInteger(index) || index < 0 || index >= staged.length) {
    throw new AppError("找不到要移除的暂存图片", { status: 404 });
  }
  const [removed] = staged.splice(index, 1);
  await writeGalleryStaging(staged);
  await removeUnusedStagedUploads([removed]);
  return {
    ok: true,
    galleryStaging: staged,
    removed,
    message: "已从暂存区移除。"
  };
}

export async function clearGalleryStaging() {
  const staged = await readGalleryStaging();
  await writeGalleryStaging([]);
  if (staged.length) await removeUnusedStagedUploads(staged);
  return {
    ok: true,
    galleryStaging: [],
    removed: staged.length,
    message: staged.length ? `已清空暂存区中的 ${staged.length} 张图片。` : "暂存区已经是空的。"
  };
}

export async function publishStagedGalleryPhotos() {
  const config = await loadGalleryConfig();
  const staged = await readGalleryStaging();
  if (!staged.length) {
    throw new AppError("暂存区里还没有图片，请先添加图片", { status: 400 });
  }

  const photosToAdd = staged.map((item, index) => {
    try {
      return normalizeGalleryPhotoInput(item);
    } catch (error) {
      if (error instanceof AppError) {
        throw new AppError(`暂存区第 ${index + 1} 张图片无效：${error.message}`, { status: error.status });
      }
      throw error;
    }
  });

  for (const [index, fields] of photosToAdd.entries()) {
    if (!config.categories.includes(fields.category)) {
      throw new AppError(`暂存区第 ${index + 1} 张图片的分类“${fields.category}”已不存在，请修改后再发布`, { status: 409 });
    }
  }

  const nextPhotos = sortGalleryPhotos([...config.photos.map((photo) => ({ ...photo })), ...photosToAdd]);
  const nextGallery = { categories: [...config.categories], photos: nextPhotos };
  const previousRaw = await readFileOrNull(GALLERY_FILE);
  let build;
  try {
    await writeGalleryConfig(nextGallery);
    build = await buildSite();
  } catch (error) {
    await rollbackFile(GALLERY_FILE, previousRaw);
    throw await wrapBuildError(error);
  }

  await writeGalleryStaging([]);

  const count = photosToAdd.length;
  const labels = photosToAdd.slice(0, 3).map((photo) => galleryPhotoLabel(photo)).join("、");
  const suffix = count > 3 ? " 等" : "";
  const git = await stageCommitAndPush({
    paths: ["content/gallery.json", "docs"],
    message: `添加图库图片：${count} 张（${labels}${suffix}）`
  });

  return {
    ok: true,
    gallery: nextGallery,
    galleryStaging: [],
    photos: photosToAdd,
    count,
    committed: git.committed,
    pushed: git.pushed,
    commit: git.commit,
    message: git.committed
      ? `暂存区中的 ${count} 张图片已一次性发布到图库并推送。`
      : "内容没有变化，未产生新的提交。",
    detail: git.output,
    warnings: build.warnings
  };
}

export async function pushCurrent() {
  return pushCurrentHead();
}
