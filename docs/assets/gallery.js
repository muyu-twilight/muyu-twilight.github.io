(function () {
  const page = document.querySelector("[data-gallery-page]");
  if (!page) return;

  const filters = Array.from(page.querySelectorAll("[data-gallery-filter]"));
  const sections = Array.from(page.querySelectorAll("[data-gallery-category]"));
  if (!filters.length || !sections.length) return;

  function applyFilter(filterValue, updateUrl) {
    const category = filterValue.startsWith("category:") ? filterValue.slice("category:".length) : "";
    let matched = filterValue === "all";
    for (const section of sections) {
      const show = filterValue === "all" || section.dataset.galleryCategory === category;
      section.hidden = !show;
      if (show) matched = true;
    }
    if (!matched) return false;

    for (const button of filters) {
      const active = button.dataset.galleryFilter === filterValue;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }

    if (updateUrl) {
      const url = new URL(window.location.href);
      if (filterValue === "all") url.searchParams.delete("category");
      else url.searchParams.set("category", category);
      window.history.replaceState(null, "", url);
    }
    return true;
  }

  for (const button of filters) {
    button.addEventListener("click", () => applyFilter(button.dataset.galleryFilter || "all", true));
  }

  const initial = new URLSearchParams(window.location.search).get("category");
  if (initial) {
    const initialFilter = `category:${initial}`;
    if (!applyFilter(initialFilter, false)) applyFilter("all", false);
  }
})();
