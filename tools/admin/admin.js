const $ = (id) => document.getElementById(id);

const els = {
  repoInfo: $("repo-info"),
  tabs: document.querySelectorAll(".tab"),
  panels: {
    write: $("tab-write"),
    manage: $("tab-manage"),
    gallery: $("tab-gallery"),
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
  coverPickGalleryBtn: $("cover-pick-gallery-btn"),
  coverFile: $("cover-file"),
  coverGalleryModal: $("cover-gallery-modal"),
  coverGalleryTitle: $("cover-gallery-title"),
  coverGalleryHint: $("cover-gallery-hint"),
  coverGalleryCloseBtn: $("cover-gallery-close-btn"),
  coverGalleryFilter: $("cover-gallery-filter"),
  coverGalleryCount: $("cover-gallery-count"),
  coverGalleryList: $("cover-gallery-list"),
  insertImageBtn: $("insert-image-btn"),
  insertGalleryImageBtn: $("insert-gallery-image-btn"),
  contentImageFile: $("content-image-file"),
  previewPostBtn: $("preview-post-btn"),
  saveDraftBtn: $("save-draft-btn"),
  publishPostBtn: $("publish-post-btn"),
  manageRefreshBtn: $("manage-refresh-btn"),
  draftCount: $("draft-count"),
  draftList: $("draft-list"),
  postCount: $("post-count"),
  postList: $("post-list"),
  galleryRefreshBtn: $("gallery-refresh-btn"),
  galleryCategoryCount: $("gallery-category-count"),
  galleryCategoryForm: $("gallery-category-form"),
  galleryCategoryFormLabel: $("gallery-category-form-label"),
  galleryCategoryName: $("gallery-category-name"),
  galleryCategorySubmit: $("gallery-category-submit"),
  galleryCategoryCancel: $("gallery-category-cancel"),
  galleryCategoryList: $("gallery-category-list"),
  galleryPhotoFormHeading: $("gallery-photo-form-heading"),
  galleryPhotoForm: $("gallery-photo-form"),
  galleryUrl: $("gallery-url"),
  galleryThumb: $("gallery-thumb"),
  galleryUploadBtn: $("gallery-upload-btn"),
  galleryFile: $("gallery-file"),
  galleryCategory: $("gallery-category"),
  galleryPreviewWrap: $("gallery-preview-wrap"),
  galleryPreview: $("gallery-preview"),
  galleryTags: $("gallery-tags"),
  galleryDate: $("gallery-date"),
  galleryDateToday: $("gallery-date-today"),
  galleryDescription: $("gallery-description"),
  gallerySubmit: $("gallery-submit"),
  galleryCancelEdit: $("gallery-cancel-edit"),
  galleryPhotoCount: $("gallery-photo-count"),
  galleryAdminList: $("gallery-admin-list"),
  galleryStagingCount: $("gallery-staging-count"),
  galleryStagingList: $("gallery-staging-list"),
  galleryPublishStaged: $("gallery-publish-staged"),
  galleryClearStaged: $("gallery-clear-staged"),
  galleryFormHint: $("gallery-form-hint"),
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
  galleryCategoryEditing: null,
  galleryPhotoEditingIndex: null,
  galleryStagedEditingIndex: null,
  galleryPickerMode: "cover",
  friendEditingIndex: null
};

const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_GALLERY_IMAGE_BYTES = 20 * 1024 * 1024;
const THUMBNAIL_MAX_SIZE = 720;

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

function safeGalleryImageUrl(value) {
  const url = String(value ?? "").trim();
  if (!url || /[\u0000-\u001f\u007f\s]/.test(url)) return "";
  if (isHttpUrl(url)) return url;
  if (url.startsWith("/uploads/") && !url.includes("..")) return url;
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

async function uploadBinary(pathname, file, extraHeaders = {}) {
  let response;
  try {
    response = await fetch(pathname, {
      method: "POST",
      headers: {
        "Content-Type": file.type,
        "X-File-Name": encodeURIComponent(file.name || "image"),
        ...extraHeaders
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

function uploadImage(file) {
  return uploadBinary("/api/upload", file);
}

function uploadGalleryImage(file, options = {}) {
  const headers = options.thumbnail ? { "X-Upload-Purpose": "thumbnail" } : {};
  return uploadBinary("/api/gallery/upload", file, headers);
}

async function createGalleryThumbnail(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("无法读取图片"));
      element.src = objectUrl;
    });
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) return null;

    const scale = Math.min(1, THUMBNAIL_MAX_SIZE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);

    const webp = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (webp) return webp;

    const fallback = document.createElement("canvas");
    fallback.width = width;
    fallback.height = height;
    const fallbackContext = fallback.getContext("2d");
    if (!fallbackContext) return null;
    fallbackContext.fillStyle = "#ffffff";
    fallbackContext.fillRect(0, 0, width, height);
    fallbackContext.drawImage(image, 0, 0, width, height);
    return new Promise((resolve) => fallback.toBlob(resolve, "image/jpeg", 0.82));
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function normalizeExifDate(value) {
  const match = String(value ?? "").trim().match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})/);
  if (!match) return "";
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

function readExifDateFromTiff(view, tiffStart) {
  if (tiffStart + 8 > view.byteLength) return "";
  const byteOrder = view.getUint16(tiffStart);
  let littleEndian;
  if (byteOrder === 0x4949) littleEndian = true;
  else if (byteOrder === 0x4d4d) littleEndian = false;
  else return "";
  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return "";

  const ifd = tiffStart + view.getUint32(tiffStart + 4, littleEndian);
  if (ifd + 2 > view.byteLength) return "";
  const count = view.getUint16(ifd, littleEndian);
  let original = "";
  let digitized = "";
  let generic = "";

  for (let index = 0; index < count; index += 1) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, littleEndian);
    if (tag !== 0x9003 && tag !== 0x9004 && tag !== 0x0132) continue;
    if (view.getUint16(entry + 2, littleEndian) !== 2) continue;
    const size = view.getUint32(entry + 4, littleEndian);
    if (size < 10 || size > 64) continue;
    const valueOffset = size <= 4 ? entry + 8 : tiffStart + view.getUint32(entry + 8, littleEndian);
    if (valueOffset + Math.min(size, 32) > view.byteLength) continue;

    let text = "";
    for (let indexByte = 0; indexByte < Math.min(size, 32); indexByte += 1) {
      const code = view.getUint8(valueOffset + indexByte);
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    const date = normalizeExifDate(text);
    if (!date) continue;
    if (tag === 0x9003) original = date;
    else if (tag === 0x9004) digitized = date;
    else if (!generic) generic = date;
  }

  return original || digitized || generic;
}

function asciiAt(bytes, offset, length) {
  let text = "";
  for (let index = 0; index < length; index += 1) text += String.fromCharCode(bytes[offset + index]);
  return text;
}

async function readPhotoExifDate(file) {
  let bytes;
  try {
    bytes = new Uint8Array(await file.slice(0, 2 * 1024 * 1024).arrayBuffer());
  } catch {
    return "";
  }
  if (bytes.length < 16) return "";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (offset + 4 > bytes.length) break;
      const size = view.getUint16(offset + 2);
      if (size < 2) break;
      const dataStart = offset + 4;
      if (
        marker === 0xe1 &&
        size >= 8 &&
        asciiAt(bytes, dataStart, 4) === "Exif" &&
        bytes[dataStart + 4] === 0 &&
        bytes[dataStart + 5] === 0
      ) {
        const date = readExifDateFromTiff(view, dataStart + 6);
        if (date) return date;
      }
      offset += 2 + size;
    }
    return "";
  }

  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSignature.every((value, index) => bytes[index] === value)) {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const size = view.getUint32(offset);
      const type = asciiAt(bytes, offset + 4, 4);
      const dataStart = offset + 8;
      if (dataStart + size > bytes.length) break;
      if (type === "eXIf") {
        const date = readExifDateFromTiff(view, dataStart);
        if (date) return date;
      }
      if (type === "IEND") break;
      offset = dataStart + size + 4;
    }
    return "";
  }

  if (bytes.length >= 12 && asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WEBP") {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const fourcc = asciiAt(bytes, offset, 4);
      const size = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      if (dataStart + size > bytes.length) break;
      if (fourcc === "EXIF") {
        let tiffStart = dataStart;
        if (size >= 6 && asciiAt(bytes, dataStart, 4) === "Exif" && bytes[dataStart + 4] === 0 && bytes[dataStart + 5] === 0) {
          tiffStart += 6;
        }
        const date = readExifDateFromTiff(view, tiffStart);
        if (date) return date;
      }
      offset = dataStart + size + (size % 2);
    }
  }
  return "";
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

function renderGalleryCategoryList(gallery, staging) {
  const categories = gallery && Array.isArray(gallery.categories) ? gallery.categories : [];
  const photos = gallery && Array.isArray(gallery.photos) ? gallery.photos : [];
  const staged = Array.isArray(staging) ? staging : [];
  els.galleryCategoryCount.textContent = `${categories.length} 个`;
  els.galleryCategoryList.innerHTML = categories.length
    ? categories
        .map((name) => {
          const count = photos.filter((photo) => photo.category === name).length;
          const stagedCount = staged.filter((photo) => photo.category === name).length;
          const countText = `${count} 张${stagedCount ? ` · 暂存 ${stagedCount}` : ""}`;
          return `<div class="gallery-category-item">
  <div class="gallery-category-main">
    <span class="gallery-category-name">${escapeHtml(name)}</span>
    <span class="gallery-category-count">${countText}</span>
  </div>
  <div class="manage-actions">
    <button type="button" class="btn ghost small" data-gallery-category-action="edit" data-name="${escapeHtml(name)}">重命名</button>
    <button type="button" class="btn danger small" data-gallery-category-action="delete" data-name="${escapeHtml(name)}">删除</button>
  </div>
</div>`;
        })
        .join("\n")
    : '<p class="manage-empty">还没有分类，先在上面添加一个分类吧。</p>';
}

function renderGalleryCategoryOptions(gallery) {
  const categories = gallery && Array.isArray(gallery.categories) ? gallery.categories : [];
  const photos = gallery && Array.isArray(gallery.photos) ? gallery.photos : [];
  const current = els.galleryCategory.value;
  els.galleryCategory.innerHTML = categories.length
    ? `<option value="">请选择分类</option>${categories
        .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
        .join("")}`
    : '<option value="">请先添加分类</option>';

  let selected = current;
  if (!categories.includes(selected)) {
    const editingPhoto = Number.isInteger(state.galleryPhotoEditingIndex) ? photos[state.galleryPhotoEditingIndex] : null;
    selected = editingPhoto && categories.includes(editingPhoto.category) ? editingPhoto.category : categories[0] || "";
  }
  els.galleryCategory.value = selected;
  els.galleryCategory.disabled = !categories.length;
}

function renderGalleryPhotoList(gallery) {
  const photos = gallery && Array.isArray(gallery.photos) ? gallery.photos : [];
  els.galleryPhotoCount.textContent = `${photos.length} 张`;
  els.galleryAdminList.innerHTML = photos.length
    ? photos
        .map((photo, index) => {
          const originalUrl = safeGalleryImageUrl(photo.url);
          const thumbUrl = safeGalleryImageUrl(photo.thumb) || originalUrl;
          const tags = Array.isArray(photo.tags) ? photo.tags.map((tag) => String(tag)).filter(Boolean) : [];
          const tagsHtml = tags.length
            ? `<span class="gallery-admin-tags">${tags
                .map((tag) => `<span class="gallery-admin-tag">${escapeHtml(tag)}</span>`)
                .join("")}</span>`
            : '<span class="gallery-admin-untagged">未加标签</span>';
          const description = String(photo.description || "").replace(/\s+/g, " ");
          const meta = [photo.date || "", description].filter(Boolean).map(escapeHtml).join(" · ");
          const thumbHtml = thumbUrl
            ? originalUrl
              ? `<a class="gallery-admin-thumb-link" href="${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer" aria-label="查看原图"><img class="gallery-admin-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy"></a>`
              : `<img class="gallery-admin-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy">`
            : '<span class="gallery-admin-thumb gallery-admin-thumb-empty" aria-hidden="true">图</span>';
          return `<article class="gallery-admin-item">
  ${thumbHtml}
  <div class="manage-main">
    <div class="manage-title">${tagsHtml} <span class="gallery-admin-badge">${escapeHtml(photo.category || "未分类")}</span></div>
    <div class="manage-meta">${meta}</div>
  </div>
  <div class="manage-actions">
    ${originalUrl ? `<a class="btn ghost small" href="${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer">查看原图</a>` : ""}
    <button type="button" class="btn ghost small" data-gallery-action="edit" data-index="${index}">编辑</button>
    <button type="button" class="btn danger small" data-gallery-action="delete" data-index="${index}">删除</button>
  </div>
</article>`;
        })
        .join("\n")
    : '<p class="manage-empty">图库里还没有图片，填写上面的表单添加第一张吧。</p>';
}

function renderGalleryStaging(staging) {
  const items = Array.isArray(staging) ? staging : [];
  els.galleryStagingCount.textContent = `${items.length} 张`;
  els.galleryStagingList.innerHTML = items.length
    ? items
        .map((photo, index) => {
          const originalUrl = safeGalleryImageUrl(photo.url);
          const thumbUrl = safeGalleryImageUrl(photo.thumb) || originalUrl;
          const tags = Array.isArray(photo.tags) ? photo.tags.map((tag) => String(tag)).filter(Boolean) : [];
          const tagsHtml = tags.length
            ? `<span class="gallery-admin-tags">${tags
                .map((tag) => `<span class="gallery-admin-tag">${escapeHtml(tag)}</span>`)
                .join("")}</span>`
            : '<span class="gallery-admin-untagged">未加标签</span>';
          const description = String(photo.description || "").replace(/\s+/g, " ");
          const meta = [photo.date || "", description].filter(Boolean).map(escapeHtml).join(" · ");
          const thumbHtml = thumbUrl
            ? originalUrl
              ? `<a class="gallery-admin-thumb-link" href="${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer" aria-label="查看原图"><img class="gallery-admin-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy"></a>`
              : `<img class="gallery-admin-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy">`
            : '<span class="gallery-admin-thumb gallery-admin-thumb-empty" aria-hidden="true">图</span>';
          return `<article class="gallery-admin-item gallery-staged-item">
  ${thumbHtml}
  <div class="manage-main">
    <div class="manage-title">${tagsHtml} <span class="gallery-admin-badge">${escapeHtml(photo.category || "未分类")}</span> <span class="gallery-staged-badge">暂存</span></div>
    <div class="manage-meta">${meta}</div>
  </div>
  <div class="manage-actions">
    ${originalUrl ? `<a class="btn ghost small" href="${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer">查看原图</a>` : ""}
    <button type="button" class="btn ghost small" data-gallery-staged-action="edit" data-index="${index}">编辑</button>
    <button type="button" class="btn danger small" data-gallery-staged-action="delete" data-index="${index}">移除</button>
  </div>
</article>`;
        })
        .join("\n")
    : '<p class="manage-empty">暂存区还是空的。填写上面的图片信息并点击“加入暂存区”，可以连续添加多张，最后一次性发布。</p>';
  els.galleryPublishStaged.disabled = !items.length;
  els.galleryClearStaged.disabled = !items.length;
  els.galleryPublishStaged.textContent = items.length ? `发布暂存图片并推送（${items.length} 张）` : "发布暂存图片并推送";
}

function renderGalleryAdmin(gallery, staging) {
  renderGalleryCategoryList(gallery, staging);
  renderGalleryCategoryOptions(gallery);
  renderGalleryStaging(staging);
  renderGalleryPhotoList(gallery);
}

async function refreshState(options = {}) {
  const data = await apiJson("/api/state");
  state.data = data;
  renderRepoInfo(data.repo);
  renderManage(data.entries);
  renderGalleryAdmin(data.gallery, data.galleryStaging);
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

function syncModalOpenState() {
  const anyOpen = !els.previewModal.hidden || !els.coverGalleryModal.hidden;
  document.body.classList.toggle("modal-open", anyOpen);
}

function openPreview(html) {
  els.previewFrame.srcdoc = html;
  els.previewModal.hidden = false;
  syncModalOpenState();
  els.previewCloseBtn.focus();
}

function closePreview() {
  els.previewModal.hidden = true;
  els.previewFrame.srcdoc = "";
  syncModalOpenState();
}

function applyGalleryPickerMode() {
  const contentMode = state.galleryPickerMode === "content";
  els.coverGalleryTitle.textContent = contentMode ? "从图库选择图片插入正文" : "从图库选择封面";
  els.coverGalleryHint.textContent = contentMode
    ? "点击图片即可在正文光标处插入 Markdown 图片引用；已发布图库图片直接可用，暂存图片发布后才会出现在图库中。"
    : "点击图片即可设为文章封面；已发布图库图片直接显示，暂存图片发布后才会出现在图库中。";
}

function renderCoverGalleryPicker() {
  const gallery = (state.data && state.data.gallery) || { categories: [], photos: [] };
  const photos = Array.isArray(gallery.photos) ? gallery.photos : [];
  const filter = els.coverGalleryFilter.value.trim().toLowerCase();
  const terms = filter ? filter.split(/\s+/).filter(Boolean) : [];
  const currentCover = els.postCover.value.trim();
  const contentText = els.postContent.value;
  const contentMode = state.galleryPickerMode === "content";
  const items = [];

  for (const photo of photos) {
    const url = safeGalleryImageUrl(photo.url);
    if (!url) continue;
    const tags = Array.isArray(photo.tags) ? photo.tags.map((tag) => String(tag)).filter(Boolean) : [];
    const haystack = [photo.category || "", photo.date || "", photo.description || "", ...tags].join(" ").toLowerCase();
    if (terms.length && !terms.every((term) => haystack.includes(term))) continue;
    const thumb = safeGalleryImageUrl(photo.thumb) || url;
    const selected = contentMode ? Boolean(url) && contentText.includes(url) : url === currentCover;
    const alt = tags[0] || photo.category || "图库图片";
    const tagsHtml = tags.length
      ? tags.map((tag) => `<span class="gallery-admin-tag">${escapeHtml(tag)}</span>`).join("")
      : '<span class="gallery-admin-untagged">未加标签</span>';
    const meta = [photo.category || "未分类", photo.date || ""].filter(Boolean).map(escapeHtml).join(" · ");
    const actionTitle = contentMode ? "插入到正文" : "设为文章封面";
    const selectedLabel = contentMode ? "已在正文中" : "当前封面";
    items.push(`<button type="button" class="cover-picker-item${selected ? " is-selected" : ""}" data-cover-url="${escapeHtml(url)}" data-cover-alt="${escapeHtml(alt)}" aria-pressed="${selected ? "true" : "false"}" title="${actionTitle}">
  <span class="cover-picker-thumb"><img src="${escapeHtml(thumb)}" alt="" loading="lazy"></span>
  <span class="cover-picker-info">
    <span class="gallery-admin-tags">${tagsHtml}</span>
    <span class="cover-picker-sub">${meta}</span>
  </span>
  ${selected ? `<span class="cover-picker-selected">${selectedLabel}</span>` : ""}
</button>`);
  }

  els.coverGalleryCount.textContent = terms.length ? `${items.length} / ${photos.length} 张` : `${photos.length} 张`;
  if (!photos.length) {
    els.coverGalleryList.innerHTML = contentMode
      ? '<p class="manage-empty gallery-picker-empty">图库还没有图片。请先到“图库管理”添加并发布图片，再回来选择插入。</p>'
      : '<p class="manage-empty gallery-picker-empty">图库还没有图片。请先到“图库管理”添加并发布图片，再回来选择封面。</p>';
    return;
  }
  if (!items.length) {
    els.coverGalleryList.innerHTML = '<p class="manage-empty gallery-picker-empty">没有找到匹配的图库图片，换个标签或分类试试。</p>';
    return;
  }
  els.coverGalleryList.innerHTML = `<div class="gallery-picker-grid">${items.join("\n")}</div>`;
}

async function openCoverGalleryPicker(mode = "cover") {
  if (state.busy) return;
  state.galleryPickerMode = mode === "content" ? "content" : "cover";
  await quietRefresh();
  applyGalleryPickerMode();
  els.coverGalleryFilter.value = "";
  renderCoverGalleryPicker();
  els.coverGalleryModal.hidden = false;
  syncModalOpenState();
  els.coverGalleryFilter.focus();
}

function closeCoverGalleryPicker() {
  if (els.coverGalleryModal.hidden) return;
  els.coverGalleryModal.hidden = true;
  syncModalOpenState();
  const trigger = state.galleryPickerMode === "content" ? els.insertGalleryImageBtn : els.coverPickGalleryBtn;
  if (trigger) trigger.focus();
}

function handleCoverGalleryPick(event) {
  const button = event.target.closest("[data-cover-url]");
  if (!button || state.busy) return;
  const url = button.dataset.coverUrl || "";
  if (!url) return;
  if (state.galleryPickerMode === "content") {
    const alt = button.dataset.coverAlt || "图库图片";
    closeCoverGalleryPicker();
    insertImageIntoContent(url, alt);
    showNotice({ title: "已从图库插入正文", message: "已在正文光标处插入图库图片引用。", type: "success" });
    return;
  }
  els.postCover.value = url;
  closeCoverGalleryPicker();
  showNotice({ title: "已选择封面", message: "已从图库选择图片作为文章封面。", type: "success" });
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
  if (name === "manage" || name === "gallery" || name === "friends") {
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

function applyGalleryCategoryMode() {
  const editing = state.galleryCategoryEditing !== null;
  els.galleryCategoryFormLabel.textContent = editing ? "重命名分类" : "添加分类";
  els.galleryCategorySubmit.textContent = editing ? "保存重命名并推送" : "添加分类";
  els.galleryCategoryCancel.hidden = !editing;
}

function resetGalleryCategoryForm() {
  state.galleryCategoryEditing = null;
  els.galleryCategoryForm.reset();
  applyGalleryCategoryMode();
}

function applyGalleryPhotoMode() {
  const editingPublished = Number.isInteger(state.galleryPhotoEditingIndex);
  const editingStaged = Number.isInteger(state.galleryStagedEditingIndex);
  const editing = editingPublished || editingStaged;
  els.galleryPhotoFormHeading.textContent = editingPublished ? "编辑图片" : editingStaged ? "编辑暂存图片" : "添加图片";
  els.gallerySubmit.textContent = editingPublished ? "保存修改并推送" : editingStaged ? "保存到暂存区" : "加入暂存区";
  els.galleryCancelEdit.hidden = !editing;
  if (els.galleryFormHint) {
    els.galleryFormHint.textContent = editingPublished
      ? "保存后会更新 content/gallery.json、重新生成 docs/ 并提交推送。"
      : "加入暂存区不会立即推送；在暂存区点击“发布暂存图片并推送”后会统一提交推送。";
  }
}

function galleryPhotoLabel(photo = {}) {
  const tags = Array.isArray(photo.tags) ? photo.tags.map((tag) => String(tag)).filter(Boolean) : [];
  if (tags.length) {
    const label = tags.slice(0, 3).join("、");
    return tags.length > 3 ? `${label}…` : label;
  }
  return photo.category || "未命名图片";
}

function updateGalleryPreview() {
  const url = safeGalleryImageUrl(els.galleryThumb.value) || safeGalleryImageUrl(els.galleryUrl.value);
  if (!url) {
    els.galleryPreview.removeAttribute("src");
    els.galleryPreviewWrap.hidden = true;
    return;
  }
  if (els.galleryPreview.getAttribute("src") !== url) els.galleryPreview.src = url;
  els.galleryPreviewWrap.hidden = false;
}

function resetGalleryPhotoForm() {
  state.galleryPhotoEditingIndex = null;
  state.galleryStagedEditingIndex = null;
  els.galleryPhotoForm.reset();
  els.galleryDate.value = todayLocal();
  els.galleryFile.value = "";
  els.galleryThumb.value = "";
  els.galleryPreview.removeAttribute("src");
  els.galleryPreviewWrap.hidden = true;
  applyGalleryPhotoMode();
  renderGalleryCategoryOptions((state.data && state.data.gallery) || { categories: [], photos: [] });
}

function loadGalleryCategory(name) {
  if (!state.data) return;
  const gallery = state.data.gallery || { categories: [], photos: [] };
  if (!gallery.categories.includes(name)) {
    showNotice({ title: "找不到分类", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }
  state.galleryCategoryEditing = name;
  els.galleryCategoryName.value = name;
  applyGalleryCategoryMode();
  els.galleryCategoryForm.scrollIntoView({ behavior: "smooth", block: "center" });
  els.galleryCategoryName.focus({ preventScroll: true });
  els.galleryCategoryName.select();
}

async function handleGalleryCategorySubmit(event) {
  event.preventDefault();
  if (state.busy) return;
  const name = els.galleryCategoryName.value.trim();
  if (!name) {
    showNotice({ title: "还不能保存", message: "请先填写分类名称。", type: "info" });
    els.galleryCategoryName.focus();
    return;
  }

  const editing = state.galleryCategoryEditing !== null;
  const previousName = state.galleryCategoryEditing || "";
  const message = editing
    ? `将把分类“${previousName}”重命名为“${name}”，关联图片会一起更新，并重新生成图库页后推送到 GitHub。确定吗？`
    : `将添加图库分类“${name}”，重新生成页面并推送到 GitHub。确定吗？`;
  if (!window.confirm(message)) return;

  setBusy(true, editing ? "正在重命名分类并推送到 GitHub…" : "正在添加分类并推送到 GitHub…");
  try {
    const result = await apiJson("/api/gallery/category", { name, originalName: previousName });
    resetGalleryCategoryForm();
    showNotice({
      title: editing ? "分类已重命名" : "分类已添加",
      message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
      type: "success"
    });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
      resetGalleryCategoryForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleDeleteGalleryCategory(name) {
  if (state.busy || !state.data) return;
  const gallery = state.data.gallery || { categories: [], photos: [] };
  if (!gallery.categories.includes(name)) {
    showNotice({ title: "找不到分类", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }
  const photoCount = gallery.photos.filter((photo) => photo.category === name).length;
  const staging = Array.isArray(state.data.galleryStaging) ? state.data.galleryStaging : [];
  const stagedCount = staging.filter((photo) => photo.category === name).length;
  if (photoCount > 0 || stagedCount > 0) {
    const detail =
      stagedCount > 0
        ? `${photoCount > 0 ? `${photoCount} 张图片和 ` : ""}${stagedCount} 张暂存图片`
        : `${photoCount} 张图片`;
    showNotice({
      title: "分类还不能删除",
      message: `分类“${name}”下还有 ${detail}，请先移走或移除这些图片，再回来删除分类。`,
      type: "error"
    });
    return;
  }
  if (!window.confirm(`确定删除图库分类“${name}”吗？\n\n这会重新生成图库页并自动 commit + push，操作不可撤销。`)) return;

  setBusy(true, "正在删除图库分类并推送到 GitHub…");
  try {
    const result = await apiJson("/api/gallery/category/delete", { name });
    if (state.galleryCategoryEditing === name) resetGalleryCategoryForm();
    showNotice({ title: "分类已删除", message: result.message, type: "success" });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (
      (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) &&
      state.galleryCategoryEditing === name
    ) {
      resetGalleryCategoryForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

function loadGalleryPhoto(index) {
  if (!state.data) return;
  const gallery = state.data.gallery || { categories: [], photos: [] };
  const photo = gallery.photos[index];
  if (!photo) {
    showNotice({ title: "找不到图片", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }

  state.galleryStagedEditingIndex = null;
  state.galleryPhotoEditingIndex = index;
  els.galleryUrl.value = photo.url || "";
  els.galleryThumb.value = photo.thumb || "";
  els.galleryTags.value = (Array.isArray(photo.tags) ? photo.tags : []).join(", ");
  els.galleryDescription.value = photo.description || "";
  els.galleryDate.value = photo.date || "";
  applyGalleryPhotoMode();
  renderGalleryCategoryOptions(gallery);
  els.galleryCategory.value = photo.category || "";
  updateGalleryPreview();
  switchTab("gallery");
  els.galleryPhotoForm.scrollIntoView({ behavior: "smooth", block: "start" });
  els.galleryTags.focus({ preventScroll: true });
}

function loadGalleryStagedPhoto(index) {
  if (!state.data) return;
  const staging = Array.isArray(state.data.galleryStaging) ? state.data.galleryStaging : [];
  const photo = staging[index];
  if (!photo) {
    showNotice({ title: "找不到暂存图片", message: "它可能已经被移除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }

  state.galleryPhotoEditingIndex = null;
  state.galleryStagedEditingIndex = index;
  els.galleryUrl.value = photo.url || "";
  els.galleryThumb.value = photo.thumb || "";
  els.galleryTags.value = (Array.isArray(photo.tags) ? photo.tags : []).join(", ");
  els.galleryDescription.value = photo.description || "";
  els.galleryDate.value = photo.date || "";
  applyGalleryPhotoMode();
  renderGalleryCategoryOptions(state.data.gallery || { categories: [], photos: [] });
  els.galleryCategory.value = photo.category || "";
  updateGalleryPreview();
  switchTab("gallery");
  els.galleryPhotoForm.scrollIntoView({ behavior: "smooth", block: "start" });
  els.galleryTags.focus({ preventScroll: true });
}

function handleGalleryPhotoCancel() {
  if (state.busy) return;
  resetGalleryPhotoForm();
  els.galleryUrl.focus();
}

async function fillMissingGalleryThumb(payload) {
  if (!payload.thumb && payload.url.startsWith("/uploads/")) {
    try {
      const imageResponse = await fetch(payload.url);
      if (imageResponse.ok) {
        const thumbnail = await createGalleryThumbnail(await imageResponse.blob());
        if (thumbnail) {
          const thumbResult = await uploadGalleryImage(thumbnail, { thumbnail: true });
          payload.thumb = thumbResult.url || "";
          els.galleryThumb.value = payload.thumb;
        }
      }
    } catch {
      // 缩略图生成失败时继续保存原图，公开页会回退到原图
    }
  }
  return payload;
}

async function handleGalleryPhotoSubmit(event) {
  event.preventDefault();
  if (state.busy) return;
  const editingPublished = Number.isInteger(state.galleryPhotoEditingIndex);
  const editingStaged = Number.isInteger(state.galleryStagedEditingIndex);
  const payload = {
    url: els.galleryUrl.value.trim(),
    thumb: els.galleryThumb.value.trim(),
    description: els.galleryDescription.value.trim(),
    tags: parseTagInput(els.galleryTags.value),
    category: els.galleryCategory.value,
    date: els.galleryDate.value
  };
  if (!payload.url) {
    showNotice({ title: "还不能保存", message: "请先上传图片，或填写图片地址。", type: "info" });
    els.galleryUrl.focus();
    return;
  }
  if (!payload.category) {
    showNotice({ title: "还不能保存", message: "请选择图片分类；如果还没有分类，请先添加一个分类。", type: "info" });
    els.galleryCategory.focus();
    return;
  }

  if (editingPublished) {
    payload.originalIndex = state.galleryPhotoEditingIndex;
    const message = "将保存图库图片修改、重新生成图库页并推送到 GitHub，确定吗？";
    if (!window.confirm(message)) return;

    setBusy(true, "正在保存图片修改并推送到 GitHub…");
    try {
      await fillMissingGalleryThumb(payload);
      const result = await apiJson("/api/gallery", payload);
      resetGalleryPhotoForm();
      showNotice({
        title: "图库图片已更新",
        message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
        type: "success"
      });
      await safeRefresh();
    } catch (error) {
      const data = (error && error.data) || {};
      if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
        resetGalleryPhotoForm();
      }
      showError(error);
      await quietRefresh();
    } finally {
      setBusy(false);
    }
    return;
  }

  const editingStagedIndex = editingStaged ? state.galleryStagedEditingIndex : null;
  setBusy(true, editingStaged ? "正在更新暂存图片…" : "正在加入暂存区…");
  try {
    await fillMissingGalleryThumb(payload);
    const request = editingStagedIndex !== null ? { ...payload, index: editingStagedIndex } : payload;
    const result = await apiJson("/api/gallery/staging", request);
    resetGalleryPhotoForm();
    const stagingCount = Array.isArray(result.galleryStaging) ? result.galleryStaging.length : 0;
    showNotice({
      title: editingStagedIndex !== null ? "暂存图片已更新" : "已加入暂存区",
      message:
        editingStagedIndex !== null
          ? `暂存区的图片信息已更新，当前共暂存 ${stagingCount} 张。`
          : `图片已加入暂存区，当前共暂存 ${stagingCount} 张。确认无误后点击“发布暂存图片并推送”，只会产生一次提交。`,
      type: "success"
    });
    await safeRefresh();
  } catch (error) {
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handlePublishStagedGallery() {
  if (state.busy || !state.data) return;
  const staging = Array.isArray(state.data.galleryStaging) ? state.data.galleryStaging : [];
  if (!staging.length) {
    showNotice({ title: "暂存区为空", message: "请先添加图片到暂存区。", type: "info" });
    return;
  }
  const message = `将把暂存区中的 ${staging.length} 张图片一起发布到图库，重新生成图库页并推送到 GitHub（只会产生 1 次提交），确定吗？`;
  if (!window.confirm(message)) return;

  setBusy(true, `正在发布 ${staging.length} 张暂存图片并推送到 GitHub…`);
  try {
    const result = await apiJson("/api/gallery/staging/publish", {});
    if (Number.isInteger(state.galleryStagedEditingIndex)) resetGalleryPhotoForm();
    showNotice({
      title: "暂存图片已发布",
      message: `${result.message}${result.commit ? `（提交 ${result.commit}）` : ""}`,
      type: "success"
    });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
      resetGalleryPhotoForm();
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleDeleteGalleryStagedPhoto(index) {
  if (state.busy || !state.data) return;
  const staging = Array.isArray(state.data.galleryStaging) ? state.data.galleryStaging : [];
  if (!staging[index]) {
    showNotice({ title: "找不到暂存图片", message: "它可能已经被移除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }

  setBusy(true, "正在从暂存区移除图片…");
  try {
    await apiJson("/api/gallery/staging/delete", { index });
    if (state.galleryStagedEditingIndex === index) resetGalleryPhotoForm();
    else if (Number.isInteger(state.galleryStagedEditingIndex) && state.galleryStagedEditingIndex > index) {
      state.galleryStagedEditingIndex -= 1;
    }
    showNotice({ title: "已从暂存区移除", message: "暂存图片及其未被引用的临时文件已清理。", type: "success" });
    await safeRefresh();
  } catch (error) {
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleClearGalleryStaging() {
  if (state.busy || !state.data) return;
  const staging = Array.isArray(state.data.galleryStaging) ? state.data.galleryStaging : [];
  if (!staging.length) return;
  if (!window.confirm(`确定清空暂存区中的 ${staging.length} 张图片吗？\n\n已上传到本机的图片文件不会删除。`)) return;

  setBusy(true, "正在清空暂存区…");
  try {
    const result = await apiJson("/api/gallery/staging/clear", {});
    if (Number.isInteger(state.galleryStagedEditingIndex)) resetGalleryPhotoForm();
    showNotice({ title: "暂存区已清空", message: result.message, type: "success" });
    await safeRefresh();
  } catch (error) {
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

function adjustGalleryPhotoEditingAfterDelete(deletedIndex) {
  const editingIndex = state.galleryPhotoEditingIndex;
  if (!Number.isInteger(editingIndex)) return;
  if (editingIndex === deletedIndex) resetGalleryPhotoForm();
  else if (editingIndex > deletedIndex) state.galleryPhotoEditingIndex = editingIndex - 1;
}

async function handleDeleteGalleryPhoto(index) {
  if (state.busy || !state.data) return;
  const gallery = state.data.gallery || { categories: [], photos: [] };
  const photo = gallery.photos[index];
  if (!photo) {
    showNotice({ title: "找不到图片", message: "它可能已经被删除，请刷新列表后再试。", type: "error" });
    quietRefresh();
    return;
  }
  const label = galleryPhotoLabel(photo);
  const message = `确定删除图库图片「${label}」吗？\n\n这会重新生成图库页并自动 commit + push，操作不可撤销。`;
  if (!window.confirm(message)) return;

  setBusy(true, "正在删除图库图片并推送到 GitHub…");
  try {
    const result = await apiJson("/api/gallery/delete", { index });
    adjustGalleryPhotoEditingAfterDelete(index);
    showNotice({ title: "图库图片已删除", message: result.message, type: "success" });
    await safeRefresh();
  } catch (error) {
    const data = (error && error.data) || {};
    if (data.stage === "git-add" || data.stage === "git-commit" || data.stage === "push" || data.committed === true) {
      adjustGalleryPhotoEditingAfterDelete(index);
    }
    showError(error);
    await quietRefresh();
  } finally {
    setBusy(false);
  }
}

async function handleGalleryFilePicked(file) {
  if (!file) return;
  if (state.busy) {
    els.galleryFile.value = "";
    return;
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showNotice({ title: "无法上传图片", message: "目前只支持 PNG、JPG、GIF、WebP 格式的图片。", type: "error" });
    els.galleryFile.value = "";
    return;
  }
  if (file.size > MAX_GALLERY_IMAGE_BYTES) {
    showNotice({ title: "图片太大了", message: "单张图库图片不能超过 20 MB，请压缩后再上传。", type: "error" });
    els.galleryFile.value = "";
    return;
  }

  let exifDate = "";
  try {
    exifDate = await readPhotoExifDate(file);
  } catch {
    exifDate = "";
  }

  setBusy(true, "正在处理图片并生成缩略图…");
  try {
    const result = await uploadGalleryImage(file);
    let thumbUrl = "";
    try {
      const thumbnail = await createGalleryThumbnail(file);
      if (thumbnail) {
        const thumbResult = await uploadGalleryImage(thumbnail, { thumbnail: true });
        thumbUrl = thumbResult.url || "";
      }
    } catch {
      thumbUrl = "";
    }
    els.galleryUrl.value = result.url;
    els.galleryThumb.value = thumbUrl;
    if (exifDate) els.galleryDate.value = exifDate;
    updateGalleryPreview();
    const dateNote = exifDate ? `已按照片信息填入日期 ${exifDate}。` : "";
    showNotice({
      title: thumbUrl ? "图片上传完成" : "原图上传完成",
      message: `${
        thumbUrl
          ? "已生成缩略图并填入图片地址。保存图片信息并推送后，图片才会出现在公开图库页。"
          : "原图已上传，但缩略图生成失败；保存后公开页会直接显示原图。"
      }${dateNote}`,
      type: thumbUrl ? "success" : "info"
    });
  } catch (error) {
    showError(error);
  } finally {
    els.galleryFile.value = "";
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
  els.coverPickGalleryBtn.addEventListener("click", () => openCoverGalleryPicker("cover"));
  els.coverFile.addEventListener("change", () => handleFilePicked(els.coverFile.files && els.coverFile.files[0], "cover"));
  els.insertImageBtn.addEventListener("click", () => els.contentImageFile.click());
  els.insertGalleryImageBtn.addEventListener("click", () => openCoverGalleryPicker("content"));
  els.contentImageFile.addEventListener("change", () =>
    handleFilePicked(els.contentImageFile.files && els.contentImageFile.files[0], "content")
  );

  els.previewCloseBtn.addEventListener("click", closePreview);
  els.previewModal.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-preview]")) closePreview();
  });
  els.coverGalleryModal.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-cover-gallery]")) closeCoverGalleryPicker();
  });
  els.coverGalleryCloseBtn.addEventListener("click", closeCoverGalleryPicker);
  els.coverGalleryList.addEventListener("click", handleCoverGalleryPick);
  els.coverGalleryFilter.addEventListener("input", renderCoverGalleryPicker);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!els.coverGalleryModal.hidden) closeCoverGalleryPicker();
    else if (!els.previewModal.hidden) closePreview();
  });

  els.noticeClose.addEventListener("click", hideNotice);
  els.manageRefreshBtn.addEventListener("click", () => {
    if (!state.busy) safeRefresh();
  });

  els.galleryRefreshBtn.addEventListener("click", () => {
    if (!state.busy) safeRefresh();
  });
  els.galleryCategoryForm.addEventListener("submit", handleGalleryCategorySubmit);
  els.galleryCategoryCancel.addEventListener("click", () => {
    if (state.busy) return;
    resetGalleryCategoryForm();
    els.galleryCategoryName.focus();
  });
  els.galleryCategoryList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-gallery-category-action]");
    if (!button) return;
    const name = button.dataset.name || "";
    if (button.dataset.galleryCategoryAction === "edit") loadGalleryCategory(name);
    else if (button.dataset.galleryCategoryAction === "delete") handleDeleteGalleryCategory(name);
  });

  els.galleryUploadBtn.addEventListener("click", () => els.galleryFile.click());
  els.galleryDateToday.addEventListener("click", () => {
    if (state.busy) return;
    els.galleryDate.value = todayLocal();
  });
  els.galleryFile.addEventListener("change", () =>
    handleGalleryFilePicked(els.galleryFile.files && els.galleryFile.files[0])
  );
  els.galleryUrl.addEventListener("input", () => {
    els.galleryThumb.value = "";
    updateGalleryPreview();
  });
  els.galleryPreview.addEventListener("error", () => {
    els.galleryPreviewWrap.hidden = true;
  });
  els.galleryPhotoForm.addEventListener("submit", handleGalleryPhotoSubmit);
  els.galleryCancelEdit.addEventListener("click", handleGalleryPhotoCancel);
  els.galleryAdminList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-gallery-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    if (button.dataset.galleryAction === "edit") loadGalleryPhoto(index);
    else if (button.dataset.galleryAction === "delete") handleDeleteGalleryPhoto(index);
  });
  els.galleryStagingList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-gallery-staged-action]");
    if (!button) return;
    const index = Number(button.dataset.index);
    if (button.dataset.galleryStagedAction === "edit") loadGalleryStagedPhoto(index);
    else if (button.dataset.galleryStagedAction === "delete") handleDeleteGalleryStagedPhoto(index);
  });
  els.galleryPublishStaged.addEventListener("click", handlePublishStagedGallery);
  els.galleryClearStaged.addEventListener("click", handleClearGalleryStaging);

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
  resetGalleryCategoryForm();
  resetGalleryPhotoForm();
  resetFriendForm();
  bindEvents();
  try {
    await refreshState({ fillAbout: true });
  } catch (error) {
    showError(error);
  }
}

init();
