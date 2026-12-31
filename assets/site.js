(function () {
  const page = document.querySelector("[data-search-page]");
  if (!page) return;

  const form = document.getElementById("search-form");
  const input = document.getElementById("search-input");
  const statusEl = document.getElementById("search-status");
  const resultsEl = document.getElementById("search-results");
  const indexUrl = page.dataset.index || "/search-index.json";

  let indexPromise = null;
  let items = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlight(text, terms) {
    const value = String(text ?? "");
    if (!terms.length) return escapeHtml(value);
    const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
    return value
      .split(pattern)
      .map((part, index) => (index % 2 === 1 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part)))
      .join("");
  }

  function buildSearchText(item) {
    return [item.title, item.category, (item.tags || []).join(" "), item.summary || "", item.content || ""]
      .join("\n")
      .toLowerCase();
  }

  function makeSnippet(item, terms) {
    const text = item.content || item.summary || "";
    if (!text) return "";
    const lower = text.toLowerCase();
    let at = -1;
    for (const term of terms) {
      at = lower.indexOf(term);
      if (at !== -1) break;
    }
    if (at === -1) at = 0;
    const start = Math.max(0, at - 45);
    const end = Math.min(text.length, start + 170);
    return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
  }

  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch(indexUrl, { cache: "no-store" })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .then((data) => {
          items = Array.isArray(data.items) ? data.items : [];
          return items;
        })
        .catch((error) => {
          indexPromise = null;
          throw error;
        });
    }
    return indexPromise;
  }

  function renderResults(matches, terms) {
    resultsEl.innerHTML = matches
      .map((item) => {
        const category = item.category
          ? `<span class="meta-sep">·</span><span>${escapeHtml(item.category)}</span>`
          : "";
        const tags = (item.tags || []).length
          ? `<div class="tags">${item.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>`
          : "";
        return `<article class="search-result">
  <h2><a href="${escapeHtml(item.url)}">${highlight(item.title, terms)}</a></h2>
  <div class="post-meta"><time datetime="${escapeHtml(item.date)}">${escapeHtml(item.date || "未注明日期")}</time>${category}</div>
  <p class="search-snippet">${highlight(makeSnippet(item, terms), terms)}</p>
  ${tags}
</article>`;
      })
      .join("\n");
  }

  async function runSearch(query) {
    const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) {
      resultsEl.innerHTML = "";
      statusEl.textContent = "";
      return;
    }

    statusEl.textContent = "搜索中…";
    try {
      const data = await loadIndex();
      const matches = data
        .filter((item) => {
          const haystack = buildSearchText(item);
          return terms.every((term) => haystack.includes(term));
        })
        .map((item, index) => {
          const title = String(item.title || "").toLowerCase();
          const titleMatched = terms.every((term) => title.includes(term));
          return { item, index, titleMatched };
        })
        .sort((a, b) => {
          if (a.titleMatched !== b.titleMatched) return a.titleMatched ? -1 : 1;
          const byDate = String(b.item.date || "").localeCompare(String(a.item.date || ""));
          return byDate !== 0 ? byDate : a.index - b.index;
        })
        .map((entry) => entry.item);

      if (matches.length) {
        renderResults(matches, terms);
        statusEl.textContent = `找到 ${matches.length} 篇与“${String(query).trim()}”相关的文章。`;
      } else {
        resultsEl.innerHTML = "";
        statusEl.textContent = `没有找到与“${String(query).trim()}”相关的文章，换个关键词试试。`;
      }
    } catch {
      resultsEl.innerHTML = "";
      statusEl.textContent = "搜索索引加载失败，请刷新页面后重试。";
    }
  }

  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const query = input.value.trim();
      const url = new URL(window.location.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      window.history.replaceState(null, "", url);
      runSearch(query);
    });
  }

  const initial = new URLSearchParams(window.location.search).get("q") || "";
  if (initial && input) {
    input.value = initial;
    runSearch(initial);
  }
})();
