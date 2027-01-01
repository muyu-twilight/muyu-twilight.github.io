(function () {
  const page = document.querySelector("[data-gallery-page]");
  if (!page) return;

  const categoryButtons = Array.from(page.querySelectorAll("[data-gallery-filter]"));
  const tagFilters = document.getElementById("gallery-tag-filters");
  const sections = Array.from(page.querySelectorAll(".gallery-section"));
  const cards = Array.from(page.querySelectorAll(".gallery-card"));
  if (!categoryButtons.length || !sections.length) return;

  const viewer = document.getElementById("gallery-viewer");
  const viewerImage = document.getElementById("gallery-viewer-image");
  const viewerStatus = document.getElementById("gallery-viewer-status");
  const viewerIndex = document.getElementById("gallery-viewer-index");
  const viewerSize = document.getElementById("gallery-viewer-size");
  const viewerTags = document.getElementById("gallery-viewer-tags");
  const viewerDescription = document.getElementById("gallery-viewer-description");
  const viewerMeta = document.getElementById("gallery-viewer-meta");
  const viewerStage = document.getElementById("gallery-viewer-stage");
  const viewerPrev = document.getElementById("gallery-viewer-prev");
  const viewerNext = document.getElementById("gallery-viewer-next");
  const viewerClose = document.getElementById("gallery-viewer-close");
  const viewerZoomOut = document.getElementById("gallery-viewer-zoom-out");
  const viewerZoomReset = document.getElementById("gallery-viewer-zoom-reset");
  const viewerZoomIn = document.getElementById("gallery-viewer-zoom-in");
  const viewerOriginal = document.getElementById("gallery-viewer-original");

  const ZOOM_LEVELS = [1, 1.5, 2, 3];
  let activeCategory = null;
  let activeTag = null;
  let currentIndex = -1;
  let visibleCards = [];
  let returnFocus = null;
  let zoomIndex = 0;

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function tagsOf(card) {
    try {
      const parsed = JSON.parse(card.dataset.galleryTags || "[]");
      return Array.isArray(parsed) ? parsed.map((tag) => String(tag)) : [];
    } catch {
      return [];
    }
  }

  function categoryFromFilter(button) {
    const value = button.dataset.galleryFilter || "all";
    if (value === "all") return null;
    if (value.startsWith("category:")) return value.slice("category:".length);
    return null;
  }

  function cardsForCategory(category) {
    return cards.filter((card) => category === null || card.dataset.galleryCategory === category);
  }

  function buildTagFilters() {
    if (!tagFilters) return;
    const counts = new Map();
    for (const card of cardsForCategory(activeCategory)) {
      for (const tag of tagsOf(card)) counts.set(tag, (counts.get(tag) || 0) + 1);
    }

    if (activeTag !== null && !counts.has(activeTag)) activeTag = null;
    if (!counts.size) {
      tagFilters.innerHTML = "";
      tagFilters.hidden = true;
      return;
    }

    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"));
    const buttons = [
      `<button type="button" class="gallery-tag-filter${activeTag === null ? " is-active" : ""}" data-gallery-tag-filter="all" aria-pressed="${activeTag === null ? "true" : "false"}">全部标签</button>`,
      ...entries.map(([tag, count]) => {
        const active = activeTag === tag;
        return `<button type="button" class="gallery-tag-filter${active ? " is-active" : ""}" data-gallery-tag-filter="tag:${escapeHtml(tag)}" aria-pressed="${active ? "true" : "false"}">${escapeHtml(tag)} <span>${count}</span></button>`;
      })
    ];
    tagFilters.innerHTML = `<span class="gallery-tag-filter-label">标签</span>${buttons.join("")}`;
    tagFilters.hidden = false;
  }

  function applyFilters() {
    for (const button of categoryButtons) {
      const active = categoryFromFilter(button) === activeCategory;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }

    for (const section of sections) {
      const categoryMatches = activeCategory === null || section.dataset.galleryCategory === activeCategory;
      let visibleCount = 0;
      for (const card of section.querySelectorAll(".gallery-card")) {
        const tagMatches = activeTag === null || tagsOf(card).includes(activeTag);
        const show = categoryMatches && tagMatches;
        card.hidden = !show;
        if (show) visibleCount += 1;
      }
      section.hidden = !categoryMatches || visibleCount === 0;
      const countEl = section.querySelector(".gallery-section-count");
      if (countEl) countEl.textContent = `${visibleCount} 张`;
    }
  }

  function updateUrl() {
    const url = new URL(window.location.href);
    if (activeCategory === null) url.searchParams.delete("category");
    else url.searchParams.set("category", activeCategory);
    if (activeTag === null) url.searchParams.delete("tag");
    else url.searchParams.set("tag", activeTag);
    window.history.replaceState(null, "", url);
  }

  function setCategory(category, updateUrlAfter = true) {
    activeCategory = category;
    activeTag = null;
    buildTagFilters();
    applyFilters();
    if (updateUrlAfter) updateUrl();
  }

  function setZoom(index, resetScroll = true) {
    zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index));
    const zoom = ZOOM_LEVELS[zoomIndex];
    if (viewerZoomReset) viewerZoomReset.textContent = `${Math.round(zoom * 100)}%`;
    if (viewer) viewer.classList.toggle("is-zoomed", zoom > 1);
    if (viewerImage) {
      if (zoom === 1) viewerImage.style.removeProperty("width");
      else viewerImage.style.width = `${Math.round(zoom * 100)}%`;
    }
    if (viewerZoomOut) viewerZoomOut.disabled = zoomIndex === 0;
    if (viewerZoomIn) viewerZoomIn.disabled = zoomIndex === ZOOM_LEVELS.length - 1;
    if (viewerStage && resetScroll) {
      viewerStage.scrollTop = 0;
      viewerStage.scrollLeft = 0;
    }
  }

  function renderViewerInfo(card) {
    if (!viewerTags || !viewerDescription || !viewerMeta) return;
    const tags = tagsOf(card);
    viewerTags.innerHTML = tags.map((tag) => `<span class="gallery-viewer-tag">${escapeHtml(tag)}</span>`).join("");
    viewerTags.hidden = tags.length === 0;

    const description = card.dataset.galleryDescription || "";
    viewerDescription.textContent = description;
    viewerDescription.hidden = !description;

    const metaParts = [];
    if (card.dataset.galleryCategory) {
      metaParts.push(`<span class="gallery-viewer-category">${escapeHtml(card.dataset.galleryCategory)}</span>`);
    }
    if (card.dataset.galleryDate) {
      metaParts.push(
        `<time class="gallery-viewer-date" datetime="${escapeHtml(card.dataset.galleryDate)}">${escapeHtml(card.dataset.galleryDate)}</time>`
      );
    }
    viewerMeta.innerHTML = metaParts.join('<span class="gallery-viewer-meta-sep" aria-hidden="true">·</span>');
    viewerMeta.hidden = metaParts.length === 0;
  }

  function loadCurrentViewerImage() {
    if (!viewer || !viewerImage) return;
    const card = visibleCards[currentIndex];
    if (!card) return;
    const trigger = card.querySelector("[data-gallery-lightbox]");
    if (!trigger) return;
    const original = trigger.getAttribute("href") || "";
    if (!original) return;
    const thumbnail = trigger.querySelector("img");

    if (viewerIndex) viewerIndex.textContent = `${currentIndex + 1} / ${visibleCards.length}`;
    if (viewerSize) viewerSize.textContent = "读取中…";
    if (viewerOriginal) viewerOriginal.href = original;
    viewerImage.alt = (thumbnail && thumbnail.getAttribute("alt")) || "图库原图";
    viewerImage.hidden = true;
    viewerImage.removeAttribute("src");
    if (viewerStatus) {
      viewerStatus.textContent = "正在加载原图…";
      viewerStatus.hidden = false;
    }
    renderViewerInfo(card);
    setZoom(0);
    viewerImage.src = original;
  }

  function openViewerAt(index, trigger) {
    if (!viewer) return;
    visibleCards = cards.filter((card) => !card.hidden);
    if (!visibleCards.length) return;
    currentIndex = Math.max(0, Math.min(visibleCards.length - 1, index));
    returnFocus = trigger || null;
    if (viewerPrev) viewerPrev.hidden = visibleCards.length <= 1;
    if (viewerNext) viewerNext.hidden = visibleCards.length <= 1;
    viewer.hidden = false;
    document.body.classList.add("gallery-viewer-open");
    loadCurrentViewerImage();
    if (viewerClose) viewerClose.focus({ preventScroll: true });
  }

  function openViewerFromTrigger(trigger) {
    const card = trigger.closest(".gallery-card");
    if (!card) return;
    visibleCards = cards.filter((item) => !item.hidden);
    const index = visibleCards.indexOf(card);
    if (index === -1) return;
    openViewerAt(index, trigger);
  }

  function closeViewer() {
    if (!viewer || !viewerImage) return;
    viewer.hidden = true;
    viewerImage.hidden = true;
    viewerImage.removeAttribute("src");
    viewerImage.style.removeProperty("width");
    if (viewerStatus) viewerStatus.hidden = true;
    if (viewerZoomReset) viewerZoomReset.textContent = "100%";
    if (viewerZoomOut) viewerZoomOut.disabled = false;
    if (viewerZoomIn) viewerZoomIn.disabled = false;
    zoomIndex = 0;
    viewer.classList.remove("is-zoomed");
    document.body.classList.remove("gallery-viewer-open");
    const target = returnFocus;
    returnFocus = null;
    if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
  }

  function navigateViewer(delta) {
    if (!viewer || viewer.hidden || visibleCards.length === 0) return;
    currentIndex = (currentIndex + delta + visibleCards.length) % visibleCards.length;
    loadCurrentViewerImage();
  }

  for (const button of categoryButtons) {
    button.addEventListener("click", () => setCategory(categoryFromFilter(button)));
  }

  if (tagFilters) {
    tagFilters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-gallery-tag-filter]");
      if (!button) return;
      const value = button.dataset.galleryTagFilter || "all";
      if (value === "all") {
        activeTag = null;
      } else if (value.startsWith("tag:")) {
        const tag = value.slice("tag:".length);
        activeTag = activeTag === tag ? null : tag;
      }
      buildTagFilters();
      applyFilters();
      updateUrl();
    });
  }

  if (viewer && viewerImage && viewerStatus) {
    viewerImage.addEventListener("load", () => {
      viewerImage.hidden = false;
      viewerStatus.hidden = true;
      if (viewerSize) viewerSize.textContent = `${viewerImage.naturalWidth} × ${viewerImage.naturalHeight}`;
    });
    viewerImage.addEventListener("error", () => {
      viewerImage.hidden = true;
      viewerStatus.textContent = "原图加载失败，请稍后重试。";
      viewerStatus.hidden = false;
      if (viewerSize) viewerSize.textContent = "加载失败";
    });
  }

  page.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-gallery-lightbox]");
    if (!trigger || !viewer) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    openViewerFromTrigger(trigger);
  });

  if (viewer) {
    if (viewerClose) viewerClose.addEventListener("click", closeViewer);
    if (viewerPrev) viewerPrev.addEventListener("click", () => navigateViewer(-1));
    if (viewerNext) viewerNext.addEventListener("click", () => navigateViewer(1));
    if (viewerZoomOut) viewerZoomOut.addEventListener("click", () => setZoom(zoomIndex - 1));
    if (viewerZoomIn) viewerZoomIn.addEventListener("click", () => setZoom(zoomIndex + 1));
    if (viewerZoomReset) viewerZoomReset.addEventListener("click", () => setZoom(0));

    document.addEventListener("keydown", (event) => {
      if (viewer.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeViewer();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigateViewer(-1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigateViewer(1);
        return;
      }
      if (event.key === "Tab") {
        const focusable = Array.from(
          viewer.querySelectorAll('button:not([disabled]):not([hidden]), a[href]')
        ).filter((element) => element.getClientRects().length > 0);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!viewer.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  const params = new URLSearchParams(window.location.search);
  const requestedCategory = params.get("category");
  if (requestedCategory && sections.some((section) => section.dataset.galleryCategory === requestedCategory)) {
    activeCategory = requestedCategory;
  }
  buildTagFilters();

  const requestedTag = params.get("tag");
  if (requestedTag && cardsForCategory(activeCategory).some((card) => tagsOf(card).includes(requestedTag))) {
    activeTag = requestedTag;
    buildTagFilters();
  }
  applyFilters();
})();
