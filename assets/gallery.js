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

  const MIN_ZOOM = 1;
  const MAX_ZOOM = 5;
  const MIN_ITEMS_PER_ROW = 3;
  let activeCategory = null;
  let activeTag = null;
  let currentIndex = -1;
  let visibleCards = [];
  let returnFocus = null;
  let zoom = 1;
  let fitWidth = 0;
  let fitHeight = 0;
  let dragState = null;
  let layoutFrame = null;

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

  function readCssPixels(element, variable, fallback) {
    const raw = getComputedStyle(element).getPropertyValue(variable).trim();
    if (!raw) return fallback;
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value)) return fallback;
    if (raw.endsWith("rem")) {
      const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize || "16") || 16;
      return value * rootSize;
    }
    return value;
  }

  function layoutSection(section) {
    const grid = section.querySelector(".gallery-grid");
    if (!grid || section.hidden) return;
    const sectionCards = cards.filter(
      (card) => card.dataset.galleryCategory === section.dataset.galleryCategory && !card.hidden
    );
    grid.replaceChildren();
    grid.classList.add("is-row-layout");
    if (!sectionCards.length) return;

    const availableWidth = grid.clientWidth;
    if (availableWidth <= 0) return;
    const gap = readCssPixels(grid, "--gallery-gap", 16);
    const targetHeight = readCssPixels(grid, "--gallery-row-height", 220);
    const entries = sectionCards.map((card) => {
      const image = card.querySelector("img");
      const ratio =
        image && image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1;
      return { card, ratio };
    });

    const rows = [];
    let current = [];
    let currentRatio = 0;
    for (const entry of entries) {
      if (current.length >= MIN_ITEMS_PER_ROW) {
        const candidateWidth = targetHeight * (currentRatio + entry.ratio) + gap * current.length;
        if (candidateWidth > availableWidth + 0.5) {
          rows.push({ entries: current, ratio: currentRatio });
          current = [];
          currentRatio = 0;
        }
      }
      current.push(entry);
      currentRatio += entry.ratio;
    }
    if (current.length) rows.push({ entries: current, ratio: currentRatio });
    if (rows.length > 1 && rows[rows.length - 1].entries.length < MIN_ITEMS_PER_ROW) {
      const lastRow = rows.pop();
      const previousRow = rows[rows.length - 1];
      previousRow.entries.push(...lastRow.entries);
      previousRow.ratio += lastRow.ratio;
    }

    rows.forEach((row, rowIndex) => {
      const isLastRow = rowIndex === rows.length - 1;
      const rowGaps = gap * Math.max(0, row.entries.length - 1);
      let rowHeight = (availableWidth - rowGaps) / row.ratio;
      if (isLastRow) rowHeight = Math.min(targetHeight, rowHeight);
      const rowElement = document.createElement("div");
      rowElement.className = "gallery-row";
      if (isLastRow) rowElement.classList.add("is-last-row");
      for (const entry of row.entries) {
        entry.card.style.width = `${(rowHeight * entry.ratio).toFixed(2)}px`;
        entry.card.style.height = "auto";
        rowElement.appendChild(entry.card);
      }
      grid.appendChild(rowElement);
    });
  }

  function layoutVisibleSections() {
    for (const section of sections) {
      if (!section.hidden) layoutSection(section);
    }
  }

  function scheduleLayout() {
    if (layoutFrame !== null) return;
    layoutFrame = window.requestAnimationFrame(() => {
      layoutFrame = null;
      layoutVisibleSections();
    });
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
      for (const card of cards) {
        if (card.dataset.galleryCategory !== section.dataset.galleryCategory) continue;
        const tagMatches = activeTag === null || tagsOf(card).includes(activeTag);
        const show = categoryMatches && tagMatches;
        card.hidden = !show;
        if (show) visibleCount += 1;
      }
      section.hidden = !categoryMatches || visibleCount === 0;
      const countEl = section.querySelector(".gallery-section-count");
      if (countEl) countEl.textContent = `${visibleCount} 张`;
    }
    scheduleLayout();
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

  function updateZoomUi() {
    if (viewer) viewer.classList.toggle("is-zoomed", zoom > 1.0005);
    if (viewerZoomReset) viewerZoomReset.textContent = `${Math.round(zoom * 100)}%`;
    if (viewerZoomOut) viewerZoomOut.disabled = zoom <= 1.0005;
    if (viewerZoomIn) viewerZoomIn.disabled = zoom >= MAX_ZOOM - 0.0005;
  }

  function applyZoomStyles() {
    if (!viewerImage || !fitWidth || !fitHeight) return;
    const appliedZoom = zoom <= 1.0005 ? 1 : zoom;
    viewerImage.style.width = `${Math.round(fitWidth * appliedZoom * 100) / 100}px`;
    viewerImage.style.height = `${Math.round(fitHeight * appliedZoom * 100) / 100}px`;
  }

  function resetViewerZoom() {
    zoom = 1;
    fitWidth = 0;
    fitHeight = 0;
    dragState = null;
    if (viewerImage) {
      viewerImage.style.removeProperty("width");
      viewerImage.style.removeProperty("height");
    }
    if (viewer) viewer.classList.remove("is-zoomed", "is-dragging");
    if (viewerZoomReset) viewerZoomReset.textContent = "100%";
    if (viewerZoomOut) viewerZoomOut.disabled = true;
    if (viewerZoomIn) viewerZoomIn.disabled = false;
    if (viewerStage) {
      viewerStage.scrollLeft = 0;
      viewerStage.scrollTop = 0;
    }
  }

  function updateFitSize() {
    if (!viewerImage || !viewerStage || !viewerImage.naturalWidth || !viewerImage.naturalHeight) {
      fitWidth = 0;
      fitHeight = 0;
      return;
    }
    const style = getComputedStyle(viewerStage);
    const availableWidth = Math.max(
      1,
      viewerStage.clientWidth - Number.parseFloat(style.paddingLeft || "0") - Number.parseFloat(style.paddingRight || "0")
    );
    const availableHeight = Math.max(
      1,
      viewerStage.clientHeight - Number.parseFloat(style.paddingTop || "0") - Number.parseFloat(style.paddingBottom || "0")
    );
    const scale = Math.min(availableWidth / viewerImage.naturalWidth, availableHeight / viewerImage.naturalHeight);
    fitWidth = Math.max(1, viewerImage.naturalWidth * scale);
    fitHeight = Math.max(1, viewerImage.naturalHeight * scale);
  }

  function setZoom(nextZoom, options = {}) {
    if (!viewerImage || !viewerStage) return;
    const anchor = options.anchor || null;
    let relativeX = 0.5;
    let relativeY = 0.5;
    if (anchor && fitWidth > 0) {
      const rect = viewerImage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        relativeX = (anchor.x - rect.left) / rect.width;
        relativeY = (anchor.y - rect.top) / rect.height;
      }
    }

    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    zoom = Math.abs(clamped - 1) < 0.0005 ? 1 : clamped;
    applyZoomStyles();
    updateZoomUi();

    if (zoom <= 1.0005) {
      dragState = null;
      if (viewer) viewer.classList.remove("is-dragging");
    }
    if (zoom <= 1.0005 || options.resetScroll) {
      viewerStage.scrollLeft = 0;
      viewerStage.scrollTop = 0;
      return;
    }
    if (anchor) {
      const rect = viewerImage.getBoundingClientRect();
      const desiredLeft = anchor.x - relativeX * rect.width;
      const desiredTop = anchor.y - relativeY * rect.height;
      viewerStage.scrollLeft += rect.left - desiredLeft;
      viewerStage.scrollTop += rect.top - desiredTop;
    }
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
    resetViewerZoom();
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
    document.body.classList.remove("gallery-viewer-open");
    viewerImage.hidden = true;
    viewerImage.removeAttribute("src");
    if (viewerStatus) viewerStatus.hidden = true;
    resetViewerZoom();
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
      updateFitSize();
      setZoom(1, { resetScroll: true });
    });
    viewerImage.addEventListener("error", () => {
      viewerImage.hidden = true;
      viewerStatus.textContent = "原图加载失败，请稍后重试。";
      viewerStatus.hidden = false;
      if (viewerSize) viewerSize.textContent = "加载失败";
      resetViewerZoom();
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
    if (viewerZoomOut) {
      viewerZoomOut.addEventListener("click", () => {
        if (!viewerStage) return;
        const rect = viewerStage.getBoundingClientRect();
        setZoom(zoom / 1.25, { anchor: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
      });
    }
    if (viewerZoomIn) {
      viewerZoomIn.addEventListener("click", () => {
        if (!viewerStage) return;
        const rect = viewerStage.getBoundingClientRect();
        setZoom(zoom * 1.25, { anchor: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
      });
    }
    if (viewerZoomReset) viewerZoomReset.addEventListener("click", () => setZoom(1, { resetScroll: true }));

    if (viewerStage) {
      viewerStage.addEventListener(
        "wheel",
        (event) => {
          if (!viewer || viewer.hidden || !viewerImage || viewerImage.hidden || !viewerImage.naturalWidth) return;
          event.preventDefault();
          const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewerStage.clientHeight || 100 : 1;
          const delta = event.deltaY * unit;
          const factor = Math.exp(-delta * 0.0015);
          const stageRect = viewerStage.getBoundingClientRect();
          setZoom(zoom * factor, {
            anchor: { x: stageRect.left + stageRect.width / 2, y: stageRect.top + stageRect.height / 2 }
          });
        },
        { passive: false }
      );

      viewerStage.addEventListener("pointerdown", (event) => {
        if (!viewer || viewer.hidden || zoom <= 1.0005) return;
        if (event.button !== 0 || event.target.closest("button, a")) return;
        event.preventDefault();
        dragState = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startLeft: viewerStage.scrollLeft,
          startTop: viewerStage.scrollTop
        };
        viewer.classList.add("is-dragging");
        try {
          viewerStage.setPointerCapture(event.pointerId);
        } catch {
          // 某些环境不支持指针捕获，不影响拖动滚动
        }
      });
      viewerStage.addEventListener("pointermove", (event) => {
        if (!dragState || event.pointerId !== dragState.pointerId) return;
        viewerStage.scrollLeft = dragState.startLeft - (event.clientX - dragState.startX);
        viewerStage.scrollTop = dragState.startTop - (event.clientY - dragState.startY);
      });
      const endDrag = (event) => {
        if (!dragState) return;
        if (event && typeof event.pointerId === "number" && event.pointerId !== dragState.pointerId) return;
        dragState = null;
        if (viewer) viewer.classList.remove("is-dragging");
      };
      viewerStage.addEventListener("pointerup", endDrag);
      viewerStage.addEventListener("pointercancel", endDrag);
      viewerStage.addEventListener("lostpointercapture", endDrag);
    }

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

  window.addEventListener("resize", () => {
    scheduleLayout();
    if (viewer && !viewer.hidden && viewerImage && viewerImage.naturalWidth) {
      updateFitSize();
      setZoom(zoom, { resetScroll: true });
    }
  });
  window.addEventListener("load", scheduleLayout);
  for (const image of page.querySelectorAll(".gallery-card-image img")) {
    if (image.complete) continue;
    image.addEventListener("load", scheduleLayout, { once: true });
    image.addEventListener("error", scheduleLayout, { once: true });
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
