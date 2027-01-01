(function () {
  const page = document.querySelector("[data-gallery-page]");
  if (!page) return;

  const categoryButtons = Array.from(page.querySelectorAll("[data-gallery-filter]"));
  const tagFilters = document.getElementById("gallery-tag-filters");
  const sections = Array.from(page.querySelectorAll(".gallery-section"));
  const cards = Array.from(page.querySelectorAll(".gallery-card"));
  if (!categoryButtons.length || !sections.length) return;

  const lightbox = document.getElementById("gallery-lightbox");
  const lightboxImage = document.getElementById("gallery-lightbox-image");
  const lightboxStatus = document.getElementById("gallery-lightbox-status");
  const lightboxTitle = document.getElementById("gallery-lightbox-title");
  const lightboxClose = document.getElementById("gallery-lightbox-close");

  let activeCategory = null;
  let activeTag = null;
  let lastTrigger = null;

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

  function openLightbox(trigger) {
    if (!lightbox || !lightboxImage || !lightboxStatus || !lightboxClose) return;
    const original = trigger.getAttribute("href") || "";
    if (!original) return;

    lastTrigger = trigger;
    const card = trigger.closest(".gallery-card");
    const tags = card ? tagsOf(card) : [];
    const thumbnail = trigger.querySelector("img");
    if (lightboxTitle) lightboxTitle.textContent = tags.length ? tags.slice(0, 8).join("、") : "查看原图";
    lightboxImage.alt = (thumbnail && thumbnail.getAttribute("alt")) || "图库原图";
    lightboxImage.hidden = true;
    lightboxImage.removeAttribute("src");
    lightboxStatus.textContent = "正在加载原图…";
    lightboxStatus.hidden = false;

    lightbox.hidden = false;
    document.body.classList.add("gallery-lightbox-open");
    lightboxClose.focus({ preventScroll: true });
    lightboxImage.src = original;
  }

  function closeLightbox() {
    if (!lightbox || !lightboxImage) return;
    lightbox.hidden = true;
    lightboxImage.hidden = true;
    lightboxImage.removeAttribute("src");
    document.body.classList.remove("gallery-lightbox-open");
    if (lastTrigger) lastTrigger.focus({ preventScroll: true });
  }

  if (lightbox && lightboxImage && lightboxStatus) {
    lightboxImage.addEventListener("load", () => {
      lightboxImage.hidden = false;
      lightboxStatus.hidden = true;
    });
    lightboxImage.addEventListener("error", () => {
      lightboxImage.hidden = true;
      lightboxStatus.textContent = "原图加载失败，请稍后重试。";
      lightboxStatus.hidden = false;
    });
  }

  page.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-gallery-lightbox]");
    if (!trigger || !lightbox) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    openLightbox(trigger);
  });

  if (lightbox) {
    lightbox.addEventListener("click", (event) => {
      if (event.target.closest("[data-gallery-lightbox-close]")) closeLightbox();
    });
    document.addEventListener("keydown", (event) => {
      if (lightbox.hidden) return;
      if (event.key === "Escape") {
        closeLightbox();
      } else if (event.key === "Tab" && lightboxClose) {
        event.preventDefault();
        lightboxClose.focus();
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
