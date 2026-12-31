import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { absoluteUrl, loadFriendsConfig, loadSiteConfig, readAbout, writeAbout } from "./config.mjs";
import { AppError } from "./errors.mjs";
import { getRepoInfo, pushCurrentHead, stageCommitAndPush } from "./git.mjs";
import { FRIENDS_FILE, ROOT } from "./paths.mjs";
import {
  assertValidSlug,
  draftExists,
  generateUniqueSlug,
  listEntries,
  normalizePostInput,
  normalizeSlugInput,
  postExists,
  postFilePath,
  readPostFile,
  writePostFile
} from "./post.mjs";
import { buildSite } from "./site.mjs";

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

function referencedUploadPaths(build) {
  return build.uploadRefs
    .map((ref) => `content${ref}`)
    .filter((relativePath) => existsSync(path.join(ROOT, relativePath)));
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
  const [entries, about, site, repo, friends] = await Promise.all([
    listEntries(),
    readAbout(),
    loadSiteConfig(),
    getRepoInfo(),
    loadFriendsConfig()
  ]);
  return {
    site,
    about: { content: about },
    entries,
    repo,
    friends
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
      forcePaths: referencedUploadPaths(build),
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
      forcePaths: referencedUploadPaths(build),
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
      forcePaths: referencedUploadPaths(build),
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
      forcePaths: referencedUploadPaths(build),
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
      forcePaths: referencedUploadPaths(build),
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

export async function pushCurrent() {
  return pushCurrentHead();
}
