const $ = (id) => document.getElementById(id);

const els = {
  repoInfo: $("repo-info"),
  tabs: document.querySelectorAll(".tab"),
  panels: {
    write: $("tab-write"),
    manage: $("tab-manage"),
    friends: $("tab-friends"),
    about: $("tab-about")
  },
  writeHeading: $("write-heading"),
  newPostBtn: $("new-post-btn"),
  postForm: $("post-form"),
  postTitle: $("post-title"),
  postSlug: $("post-slug"),
  postDate: $("post-date"),
  postCategory: $("post-category"),
  postTags: $("post-tags"),
  postSummary: $("post-summary"),
  postCover: $("post-cover"),
  postPinned: $("post-pinned"),
  postContent: $("post-content"),
  coverUploadBtn: $("cover-upload-btn"),
  coverFile: $("cover-file"),
  insertImageBtn: $("insert-image-btn"),
  contentImageFile: $("content-image-file"),
  previewPostBtn: $("preview-post-btn"),
  saveDraftBtn: $("save-draft-btn"),
  publishPostBtn: $("publish-post-btn"),
  manageRefreshBtn: $("manage-refresh-btn"),
  draftCount: $("draft-count"),
  draftList: $("draft-list"),
  postCount: $("post-count"),
  postList: $("post-list"),
  newFriendBtn: $("new-friend-btn"),
  friendForm: $("friend-form"),
  friendFormHeading: $("friend-form-heading"),
  friendName: $("friend-name"),
  friendUrl: $("friend-url"),
  friendAvatar: $("friend-avatar"),
  friendDescription: $("friend-description"),
  publishFriendBtn: $("publish-friend-btn"),
  cancelFriendEditBtn: $("cancel-friend-edit-btn"),
  friendAdminCount: $("friend-admin-count"),
  friendAdminList: $("friend-admin-list"),
  aboutContent: $("about-content"),
  previewAboutBtn: $("preview-about-btn"),
  publishAboutBtn: $("publish-about-btn"),
  previewModal: $("preview-modal"),
  previewFrame: $("preview-frame"),
  previewCloseBtn: $("preview-close-btn"),
  busyOverlay: $("busy-overlay"),
  busyText: $("busy-text"),
  notice: $("notice"),
  noticeTitle: $("notice-title"),
  noticeMessage: $("notice-message"),
  noticeDetail: $("notice-detail"),
  noticeLink: $("notice-link"),
  noticeClose: $("notice-close")
};

const state = {
  data: null,
  current: { mode: "new", originalSlug: null },
  busy: false,
  tab: "write",
  noticeTimer: null,
  friendEditingIndex: null
};

const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function safeExternalUrl(value) {
  const url = String(value ?? "").trim();
  return isHttpUrl(url) && !/[\u0000-\u001f\u007f\s]/.test(url) ? url : "";
}

function safeFriendAvatarUrl(value) {
  const url = String(value ?? "").trim();
  if (!url) return "";
  if (isHttpUrl(url) && !/[\u0000-\u001f\u007f\s]/.test(url)) return url;
  if ((url.startsWith("/assets/") || url.startsWith("/uploads/")) && !url.includes("..")) return url;
  return "";
}

function todayLocal() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseTagInput(value) {
  const seen = new Set();
  const tags = [];
  for (const part of String(value ?? "").split(/[,，]/)) {
    const tag = part.trim().replace(/\s+/g, " ");
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

function applyEditorMode() {
  const mode = state.current.mode;
  els.postSlug.disabled = mode !== "new";
  els.saveDraftBtn.hidden = mode === "post";
  els.writeHeading.textContent = mode === "new" ? "新建文章" : mode === "draft" ? "编辑草稿" : "编辑已发布文章";
  els.publishPostBtn.textContent = mode === "post" ? "保存修改并推送" : "发布并推送";
}

function resetPostForm() {
  state.current = { mode: "new", originalSlug: null };
  els.postForm.reset();
  els.postDate.value = todayLocal();
  applyEditorMode();
}

function setBusy(busy, text = "正在处理…") {
  state.busy = busy;
  els.busyOverlay.hidden = !busy;
  els.busyText.textContent = text;
}

function hideNotice() {
  if (state.noticeTimer) {
    clearTimeout(state.noticeTimer);
    state.noticeTimer = null;
  }
  els.notice.hidden = true;
}

function showNotice({ title, message = "", type = "info", detail = "", link = "" }) {
  if (state.noticeTimer) {
    clearTimeout(state.noticeTimer);
    state.noticeTimer = null;
  }
  els.notice.className = `notice ${type}`;
  els.noticeTitle.textContent = title;
  els.noticeMessage.textContent = message;
  els.noticeMessage.hidden = !message;
  if (detail) {
    els.noticeDetail.hidden = false;
    els.noticeDetail.textContent = String(detail).slice(0, 12000);
  } else {
    els.noticeDetail.hidden = true;
    els.noticeDetail.textContent = "";
  }
  if (link) {
    els.noticeLink.hidden = false;
    els.noticeLink.href = link;
  } else {
    els.noticeLink.hidden = true;
    els.noticeLink.removeAttribute("href");
  }
  els.notice.hidden = false;
  if (type === "success") {
    state.noticeTimer = setTimeout(() => {
      if (!state.busy) hideNotice();
    }, 12000);
  }
}

function showError(error) {
  const data = (error && error.data) || {};
  let title = "操作失败";
  if (data.stage === "push") {
    title = data.deleted ? "已从本地删除，但推送失败" : "已保存到本地，但推送失败";
  } else if (data.stage === "git-commit" || data.stage === "git-add") {
    title = "内容已生成，但提交失败";
  } else if (data.stage === "build") {
    title = "站点生成失败";
  } else if (data.stage === "network") {
    title = "无法连接本地服务";
  }
  showNotice({
    title,
    message: (error && error.message) || "操作失败",
    type: "error",
    detail: data.detail || ""
  });
}

async function apiJson(pathname, payload) {
  const request = {
    method: payload === undefined ? "GET" : "POST",
    headers: {}
  };
  if (payload !== undefined) {
    request.headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(payload);
  }

  let response;
  try {
    response = await fetch(pathname, request);
  } catch (error) {
    const wrapped = new Error("无法连接本地写作服务，请确认终端里的写作台仍在运行，然后重试。");
    wrapped.data = { stage: "network", detail: String((error && error.message) || error) };
    throw wrapped;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error((data && data.error) || `请求失败（HTTP ${response.status}）`);
    error.data = data || {};
    error.status = response.status;
    throw error;
  }
  return data || {};
}

async function uploadImage(file) {
  let response;
  try {
    response = await fetch("/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": file.type,
        "X-File-Name": encodeURIComponent(file.name || "image")
      },
      body: file
    });
  } catch (error) {
    const wrapped = new Error("无法连接本地写作服务，请确认终端里的写作台仍在运行，然后重试。");
    wrapped.data = { stage: "network", detail: String((error && error.message) || error) };
    throw wrapped;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error((data && data.error) || `图片上传失败（HTTP ${response.status}）`);
    error.data = data || {};
    throw error;
  }
  return data;
}

function renderRepoInfo(repo) {
  if (!repo || !repo.available) {
    els.repoInfo.textContent = "未检测到 Git 仓库或 Git 命令不可用";
    return;
  }

  const branch = repo.branch || "未知分支";
  let html = `<span class="repo-chip" title="${escapeHtml(repo.remoteUrl || "")}">分支 ${escapeHtml(branch)}</span>`;

  if (!repo.remoteUrl) {
    html += '<span class="repo-chip warn">未配置 origin 远程仓库</span>';
  } else if (repo.ahead > 0) {
    html += `<span class="repo-chip warn">${repo.ahead} 个本地提交待推送</span>`;
    html += '<button type="button" class="btn small primary" data-action="retry-push">推送到远端</button>';
  } else if (repo.upstream) {
    html += '<span class="repo-chip ok">已与远端同步</span>';
  } else {
    html += '<span class="repo-chip warn">尚未设置上游分支</span>';
    html += '<button type="button" class="btn small primary" data-action="retry-push">推送到远端</button>';
  }

  els.repoInfo.innerHTML = html;
}

function renderManageItem(post, kind, siteUrl) {
  const base = String(siteUrl || "").replace(/\/+$/, "");
  const liveUrl = kind === "post" && base ? `${base}/posts/${encodeURIComponent(post.slug)}/` : "";
  const meta = [
    post.date || "未填日期",
    post.category || "",
    post.tags && post.tags.length ? post.tags.join(" / ") : ""
  ]
    .filter(Boolean)
    .map(escapeHtml)
    .join(" · ");

  return `<article class="manage-item">
  <div class="manage-main">
    <div class="manage-title">${post.pinned ? '<span class="mini-pin">置顶</span>' : ""}${escapeHtml(post.title)}</div>
    <div class="manage-meta">${meta}</div>
  </div>
  <div class="manage-actions">
    ${liveUrl ? `<a class="btn ghost small" href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer">查看</a>` : ""}
    <button type="button" class="btn ghost small" data-action="edit" data-kind="${kind}" data-slug="${escapeHtml(post.slug)}">编辑</button>
    <button type="button" class="btn danger small" data-action="delete" data-kind="${kind}" data-slug="${escapeHtml(post.slug)}">删除</button>
  </div>
</article>`;
}

function renderManage(entries) {
  const posts = (entries && entries.posts) || [];
  const drafts = (entries && entries.drafts) || [];
  const siteUrl = state.data && state.data.site ? state.data.site.url : "";

  els.postCount.textContent = `${posts.length} 篇`;
  els.draftCount.textContent = `${drafts.length} 篇`;
  els.postList.innerHTML = posts.length
    ? posts.map((post) => renderManageItem(post, "post", siteUrl)).join("\n")
    : '<p class="manage-empty">还没有已发布文章。</p>';
  els.draftList.innerHTML = drafts.length
    ? drafts.map((draft) => renderManageItem(draft, "draft", siteUrl)).join("\n")
    : '<p class="manage-empty">草稿箱是空的。写文章时点“保存草稿”会保存在这里，只存在本机。</p>';
}

function renderFriendAdminItem(friend, index) {
  const avatar = safeFriendAvatarUrl(friend.avatar);
  const initial = Array.from(String(friend.name || "友"))[0] || "友";
  const url = safeExternalUrl(friend.url);
  const meta = [friend.url || "", friend.description || ""]
    .filter(Boolean)
    .map(escapeHtml)
    .join(" · ");
  return `<article class="friend-admin-item">
  <div class="friend-admin-main">
    ${
      avatar
        ? `<img class="friend-admin-avatar" src="${escapeHtml(avatar)}" alt="">`
        : `<span class="friend-admin-avatar fallback" aria-hidden="true">${escapeHtml(initial)}</span>`
    }
    <div class="friend-admin-text">
      <div class="friend-admin-name">${escapeHtml(friend.name)}</div>
      <div class="friend-admin-meta">${meta}</div>
    </div>
  </div>
  <div class="manage-actions">
    ${url ? `<a class="btn ghost small" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">打开</a>` : ""}
    <button type="button" class="btn ghost small" data-friend-action="edit" data-index="${index}">编辑</button>
    <button type="button" class="btn danger small" data-friend-action="delete" data-index="${index}">删除</button>
  </div>
</article>`;
}

function renderFriendAdminList(friendsConfig) {
  const friends = friendsConfig && Array.isArray(friendsConfig.friends) ? friendsConfig.friends : [];
  els.friendAdminCount.textContent = `${friends.length} 位`;
  els.friendAdminList.innerHTML = friends.length
    ? friends.map(renderFriendAdminItem).join("\n")
    : '<p class="manage-empty">还没有收录友链，填写上面的表单添加第一个吧。</p>';
}

async function refreshState(options = {}) {
  const data = await apiJson("/api/state");
  state.data = data;
  renderRepoInfo(data.repo);
  renderManage(data.entries);
  renderFriendAdminList(data.friends);
  if (options.fillAbout) {
    els.aboutContent.value = (data.about && data.about.content) || "";
  }
  return data;
}

async function safeRefresh() {
  try {
    await refreshState();
    return true;
  } catch (error) {
    showError(error);
    return false;
  }
}

async function quietRefresh() {
  try {
    await refreshState();
  } catch {
    // 刷新状态失败时保留原来的错误提示
  }
}

function loadEntry(kind, slug) {
  if (!state.data) return;
  const list = kind === "post" ? state.data.entries.posts : state.data.entries.drafts;
  const entry = list.find((item) => item.slug === slug);
  if (!entry) {
    showNotice({ title: "找不到文章", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }

  state.current = { mode: kind, originalSlug: slug };
  els.postTitle.value = entry.title || "";
  els.postSlug.value = entry.slug;
  els.postDate.value = entry.date || "";
  els.postCategory.value = entry.category || "";
  els.postTags.value = (entry.tags || []).join(", ");
  els.postSummary.value = entry.summary || "";
  els.postCover.value = entry.cover || "";
  els.postPinned.checked = Boolean(entry.pinned);
  els.postContent.value = entry.content || "";
  applyEditorMode();
  switchTab("write");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function collectPostPayload() {
  return {
    title: els.postTitle.value,
    slug: els.postSlug.value.trim(),
    date: els.postDate.value,
    category: els.postCategory.value,
    tags: parseTagInput(els.postTags.value),
    summary: els.postSummary.value,
    cover: els.postCover.value,
    pinned: els.postPinned.checked,
    content: els.postContent.value,
    mode: state.current.mode,
    originalSlug: state.current.originalSlug || ""
  };
}

function openPreview(html) {
  els.previewFrame.srcdoc = html;
  els.previewModal.hidden = false;
  document.body.classList.add("modal-open");
  els.previewCloseBtn.focus();
}

function closePreview() {
  els.previewModal.hidden = true;
  els.previewFrame.srcdoc = "";
  document.body.classList.remove("modal-open");
}

function switchTab(name) {
  if (!Object.prototype.hasOwnProperty.call(els.panels, name)) return;
  state.tab = name;
  els.tabs.forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  for (const [key, panel] of Object.entries(els.panels)) {
    panel.hidden = key !== name;
  }
  if (name === "manage" || name === "friends") {
    if (!state.busy) safeRefresh();
  }
}

async function handlePreviewPost() {
  if (state.busy) return;
  const payload = collectPostPayload();
  if (!payload.title.trim()) {
    showNotice({ title: "还不能预览", message: "请先填写文章标题。", type: "info" });
    els.postTitle.focus();
    return;
  }
  try {
    const result = await apiJson("/api/preview", { ...payload, type: "post" });
    openPreview(result.html);
  } catch (error) {
    showError(error);
  }
}

async function handleSaveDraft() {
  if (state.busy || state.current.mode === "post") return;
  const payload = collectPostPayload();
  setBusy(true, "正在保存草稿…");
  try {
    const result = await apiJson("/api/draft", payload);
    state.current = { mode: "draft", originalSlug: result.slug };
    els.postSlug.value = result.slug;
    applyEditorMode();
    showNotice({ title: "草稿已保存", message: result.message, type: "success" });
    await safeRefresh();
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

async function handlePublish(event) {
  event.preventDefault();
  if (state.busy) return;
  const payload = collectPostPayload();
  const updating = state.current.mode === "post";
  const message = updating
    ? "将重新生成站点、提交并推送到 GitHub，确定保存修改吗？"
    : "将生成文章、提交并推送到 GitHub，确定发布吗？";
  if (!window.confirm(message)) return;

  setBusy(true, "正在生成站点并推送到 GitHub，请稍候…");
  try {
    const result = await apiJson("/api/publish", payload);
    state.current = { mode: "post", originalSlug: result.slug };
    els.postSlug.value = result.slug;
    applyEditorMode();
    showNotice({
      title: updating ? "修改已发布" : "发布成功",
      message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
      type: "success",
      link: result.url || ""
    });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.slug && (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true)) {
      state.current = { mode: "post", originalSlug: data.slug };
      els.postSlug.value = data.slug;
      applyEditorMode();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

function handleNewPost() {
  if (state.busy) return;
  const hasContent = [els.postTitle.value, els.postContent.value, els.postCategory.value, els.postTags.value, els.postSummary.value, els.postCover.value]
    .some((value) => value.trim());
  if (hasContent && !window.confirm("新建文章会清空当前表单，未保存或未发布的修改会丢失。确定继续吗？")) return;
  resetPostForm();
  els.postTitle.focus();
}

function insertImageIntoContent(url, fileName) {
  const alt = String(fileName || "图片")
    .replace(/\.[^.]+$/, "")
    .replace(/[\[\]\r\n]/g, " ")
    .trim() || "图片";
  const snippet = `![${alt}](${url})`;
  const textarea = els.postContent;
  const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : textarea.value.length;
  const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : start;
  const before = textarea.value.slice(0, start);
  const after = textarea.value.slice(end);
  const prefix = before && !before.endsWith("\n") ? "\n" : "";
  const suffix = after && !after.startsWith("\n") ? "\n" : "";
  textarea.value = `${before}${prefix}${snippet}${suffix}${after}`;
  const caret = before.length + prefix.length + snippet.length;
  textarea.focus();
  textarea.setSelectionRange(caret, caret);
}

async function handleFilePicked(file, target) {
  if (!file) return;
  if (state.busy) {
    els.coverFile.value = "";
    els.contentImageFile.value = "";
    return;
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showNotice({ title: "无法上传图片", message: "目前只支持 PNG、JPG、GIF、WebP 格式的图片。", type: "error" });
    els.coverFile.value = "";
    els.contentImageFile.value = "";
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showNotice({ title: "图片太大了", message: "单张图片不能超过 10 MB，请压缩后再上传。", type: "error" });
    els.coverFile.value = "";
    els.contentImageFile.value = "";
    return;
  }

  setBusy(true, "正在上传图片…");
  try {
    const result = await uploadImage(file);
    if (target === "cover") {
      els.postCover.value = result.url;
      showNotice({
        title: "封面上传完成",
        message: "已自动填入封面图地址。图片会在文章发布时随站点的公开文件一起推送到远端。",
        type: "success"
      });
    } else {
      insertImageIntoContent(result.url, file.name);
      showNotice({
        title: "图片已插入正文",
        message: "图片会在文章发布时随站点的公开文件一起推送到远端。",
        type: "success"
      });
    }
  } catch (error) {
    showError(error);
  } finally {
    els.coverFile.value = "";
    els.contentImageFile.value = "";
    setBusy(false);
  }
}

async function handleRetryPush() {
  if (state.busy) return;
  setBusy(true, "正在把本地提交推送到远端…");
  try {
    const result = await apiJson("/api/push", {});
    showNotice({ title: "推送完成", message: result.message || "已推送到远端。", type: "success" });
    await safeRefresh();
  } catch (error) {
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleDelete(kind, slug) {
  if (state.busy || !state.data) return;
  const list = kind === "post" ? state.data.entries.posts : state.data.entries.drafts;
  const entry = list.find((item) => item.slug === slug);
  const title = entry ? entry.title : slug;
  const isPost = kind === "post";
  const message = isPost
    ? `确定删除《${title}》吗？\n\n这会删除源文件、重新生成站点，并自动 commit + push。线上页面稍后会消失，此操作不可撤销。`
    : `确定删除草稿《${title}》吗？\n\n草稿只保存在本机，删除后不可恢复。`;
  if (!window.confirm(message)) return;

  setBusy(true, isPost ? "正在删除文章并推送到 GitHub…" : "正在删除草稿…");
  try {
    const result = await apiJson("/api/delete", { kind, slug });
    showNotice({ title: isPost ? "文章已删除" : "草稿已删除", message: result.message, type: "success" });
    if (state.current.originalSlug === slug && state.current.mode === kind) {
      resetPostForm();
    }
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.deleted === true && state.current.originalSlug === slug && state.current.mode === kind) {
      resetPostForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

function resetFriendForm() {
  state.friendEditingIndex = null;
  els.friendForm.reset();
  applyFriendFormMode();
}

function applyFriendFormMode() {
  const editing = Number.isInteger(state.friendEditingIndex);
  els.friendFormHeading.textContent = editing ? "编辑友链" : "添加友链";
  els.publishFriendBtn.textContent = editing ? "保存修改并推送" : "添加并推送";
  els.cancelFriendEditBtn.hidden = !editing;
}

function collectFriendPayload() {
  return {
    name: els.friendName.value.trim(),
    url: els.friendUrl.value.trim(),
    avatar: els.friendAvatar.value.trim(),
    description: els.friendDescription.value.trim(),
    originalIndex: state.friendEditingIndex
  };
}

function loadFriend(index) {
  if (!state.data) return;
  const friends = state.data.friends && Array.isArray(state.data.friends.friends) ? state.data.friends.friends : [];
  const friend = friends[index];
  if (!friend) {
    showNotice({ title: "找不到友链", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }

  state.friendEditingIndex = index;
  els.friendName.value = friend.name || "";
  els.friendUrl.value = friend.url || "";
  els.friendAvatar.value = friend.avatar || "";
  els.friendDescription.value = friend.description || "";
  applyFriendFormMode();
  switchTab("friends");
  els.friendForm.scrollIntoView({ behavior: "smooth", block: "start" });
  els.friendName.focus({ preventScroll: true });
}

function handleNewFriend() {
  if (state.busy) return;
  const hasContent = [els.friendName.value, els.friendUrl.value, els.friendAvatar.value, els.friendDescription.value].some(
    (value) => value.trim()
  );
  if (hasContent && !window.confirm("新建友链会清空当前表单，未保存的修改会丢失。确定继续吗？")) return;
  resetFriendForm();
  els.friendName.focus();
}

async function handleFriendSubmit(event) {
  event.preventDefault();
  if (state.busy) return;
  const payload = collectFriendPayload();
  const editing = Number.isInteger(state.friendEditingIndex);
  const message = editing
    ? "将保存友链修改、重新生成友链页面并推送到 GitHub，确定吗？"
    : "将添加友链、重新生成友链页面并推送到 GitHub，确定吗？";
  if (!window.confirm(message)) return;

  setBusy(true, editing ? "正在保存友链并推送到 GitHub…" : "正在添加友链并推送到 GitHub…");
  try {
    const result = await apiJson("/api/friend", payload);
    resetFriendForm();
    showNotice({
      title: editing ? "友链已更新" : "友链已添加",
      message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
      type: "success"
    });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
      resetFriendForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleDeleteFriend(index) {
  if (state.busy || !state.data) return;
  const friends = state.data.friends && Array.isArray(state.data.friends.friends) ? state.data.friends.friends : [];
  const friend = friends[index];
  if (!friend) {
    showNotice({ title: "找不到友链", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }
  const message = `确定删除友链「${friend.name}」吗？\n\n这会重新生成友链页面并自动 commit + push，操作不可撤销。`;
  if (!window.confirm(message)) return;

  setBusy(true, "正在删除友链并推送到 GitHub…");
  try {
    const result = await apiJson("/api/friend/delete", { index });
    resetFriendForm();
    showNotice({ title: "友链已删除", message: result.message, type: "success" });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
      resetFriendForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handlePreviewAbout() {
  if (state.busy) return;
  try {
    const result = await apiJson("/api/preview", { type: "about", content: els.aboutContent.value });
    openPreview(result.html);
  } catch (error) {
    showError(error);
  }
}

async function handlePublishAbout() {
  if (state.busy) return;
  if (!window.confirm("将重新生成关于页、提交并推送到 GitHub，确定保存吗？")) return;
  setBusy(true, "正在更新关于页并推送到 GitHub…");
  try {
    const result = await apiJson("/api/about", { content: els.aboutContent.value });
    els.aboutContent.value = result.content;
    const base = state.data && state.data.site && state.data.site.url ? state.data.site.url.replace(/\/+$/, "") : "";
    showNotice({
      title: "关于页已更新",
      message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
      type: "success",
      link: base ? `${base}/about/` : ""
    });
    await safeRefresh();
  } catch (error) {
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

function bindEvents() {
  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  els.newPostBtn.addEventListener("click", handleNewPost);
  els.postForm.addEventListener("submit", handlePublish);
  els.postForm.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
    }
  });

  els.previewPostBtn.addEventListener("click", handlePreviewPost);
  els.saveDraftBtn.addEventListener("click", handleSaveDraft);

  els.coverUploadBtn.addEventListener("click", () => els.coverFile.click());
  els.coverFile.addEventListener("change", () => handleFilePicked(els.coverFile.files && els.coverFile.files[0], "cover"));
  els.insertImageBtn.addEventListener("click", () => els.contentImageFile.click());
  els.contentImageFile.addEventListener("change", () =>
    handleFilePicked(els.contentImageFile.files && els.contentImageFile.files[0], "content")
  );

  els.previewCloseBtn.addEventListener("click", closePreview);
  els.previewModal.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-preview]")) closePreview();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.previewModal.hidden) closePreview();
  });

  els.noticeClose.addEventListener("click", hideNotice);
  els.manageRefreshBtn.addEventListener("click", () => {
    if (!state.busy) safeRefresh();
  });

  els.newFriendBtn.addEventListener("click", handleNewFriend);
  els.friendForm.addEventListener("submit", handleFriendSubmit);
  els.friendForm.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
    }
  });
  els.cancelFriendEditBtn.addEventListener("click", () => {
    if (state.busy) return;
    resetFriendForm();
    els.friendName.focus();
  });
  els.friendAdminList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-friend-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    if (button.dataset.friendAction === "edit") loadFriend(index);
    else if (button.dataset.friendAction === "delete") handleDeleteFriend(index);
  });

  els.draftList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "edit") loadEntry("draft", button.dataset.slug);
    else if (button.dataset.action === "delete") handleDelete("draft", button.dataset.slug);
  });
  els.postList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "edit") loadEntry("post", button.dataset.slug);
    else if (button.dataset.action === "delete") handleDelete("post", button.dataset.slug);
  });

  els.repoInfo.addEventListener("click", (event) => {
    const button = event.target.closest('button[data-action="retry-push"]');
    if (button) handleRetryPush();
  });

  els.previewAboutBtn.addEventListener("click", handlePreviewAbout);
  els.publishAboutBtn.addEventListener("click", handlePublishAbout);

  window.addEventListener("beforeunload", (event) => {
    if (state.busy) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}

async function init() {
  resetPostForm();
  resetFriendForm();
  bindEvents();
  try {
    await refreshState({ fillAbout: true });
  } catch (error) {
    showError(error);
  }
}

init();
