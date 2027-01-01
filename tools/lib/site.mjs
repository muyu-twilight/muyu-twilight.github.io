import crypto from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { absoluteUrl, loadFriendsConfig, loadGalleryConfig, loadSiteConfig, readAbout } from "./config.mjs";
import { escapeHtml, markdownToPlainText, renderMarkdown } from "./markdown.mjs";
import { listEntries } from "./post.mjs";
import { ASSETS_DIR, CONTENT_DIR, DOCS_DIR, ROOT } from "./paths.mjs";

const NAV_ITEMS = [
  { key: "home", label: "首页", href: "/" },
  { key: "archive", label: "归档", href: "/archive/" },
  { key: "categories", label: "分类", href: "/categories/" },
  { key: "tags", label: "标签", href: "/tags/" },
  { key: "gallery", label: "图库", href: "/gallery/" },
  { key: "friends", label: "友链", href: "/friends/" },
  { key: "search", label: "搜索", href: "/search/" },
  { key: "about", label: "关于", href: "/about/" }
];

function versionedAsset(fileName) {
  try {
    const hash = crypto.createHash("sha1").update(readFileSync(path.join(ASSETS_DIR, fileName))).digest("hex").slice(0, 8);
    return `/assets/${fileName}?v=${hash}`;
  } catch {
    return `/assets/${fileName}`;
  }
}

const ASSET_URLS = new Map(
  ["site.css", "site.js", "friends.js", "gallery.js", "archive.js"].map((fileName) => [fileName, versionedAsset(fileName)])
);

function truncate(text, length) {
  const value = String(text ?? "");
  const chars = Array.from(value);
  if (chars.length <= length) return value;
  return `${chars.slice(0, length).join("")}…`;
}

function displayDate(date) {
  return date || "未注明日期";
}

function postSummary(post) {
  const summary = String(post.summary ?? "").trim();
  if (summary) return summary;
  return truncate(markdownToPlainText(post.content), 140);
}

function safeCover(raw) {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/uploads/") && !url.includes("..")) return url;
  return "";
}

function safeSiteImage(raw) {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/uploads/") && !url.includes("..")) return url;
  if (url.startsWith("/assets/") && !url.includes("..")) return url;
  return "";
}

function safeExternalUrl(raw) {
  const url = String(raw ?? "").trim();
  if (!url || /[\u0000-\u001f\u007f\s]/.test(url)) return "";
  if (!/^https?:\/\//i.test(url)) return "";
  return url;
}

function safeFriendAvatar(raw) {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return /[\u0000-\u001f\u007f\s]/.test(url) ? "" : url;
  if ((url.startsWith("/uploads/") || url.startsWith("/assets/")) && !url.includes("..")) return url;
  return "";
}

function safeGalleryImage(raw) {
  const url = String(raw ?? "").trim();
  if (!url || /[\u0000-\u001f\u007f\s]/.test(url)) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/uploads/") && !url.includes("..")) return url;
  return "";
}

export function buildGalleryThumbMap(gallery) {
  const map = new Map();
  const photos = Array.isArray(gallery?.photos) ? gallery.photos : [];
  for (const photo of photos) {
    const url = safeGalleryImage(photo?.url);
    const thumb = safeGalleryImage(photo?.thumb);
    if (url && thumb && thumb !== url) map.set(url, thumb);
  }
  return map;
}

function displayImageUrl(url, thumbMap) {
  const value = String(url ?? "").trim();
  if (!value) return "";
  return thumbMap && thumbMap.has(value) ? thumbMap.get(value) : value;
}

function renderContentWithThumbs(markdown, ctx) {
  const thumbMap = ctx?.galleryThumbs;
  if (!thumbMap || !thumbMap.size) return renderMarkdown(markdown);
  return renderMarkdown(markdown, {
    resolveImageUrl: (url) => displayImageUrl(url, thumbMap)
  });
}

function safeDirName(term) {
  let name = String(term)
    .normalize("NFC")
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.\-]+|[.\-]+$/g, "")
    .slice(0, 60)
    .replace(/[.\-]+$/g, "");
  if (!name) name = "term";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = `_${name}`;
  return name;
}

function buildTaxonomy(termsMap, section) {
  const used = new Map();
  const list = [...termsMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "zh-Hans-CN"))
    .map(([name, posts]) => {
      let dir = safeDirName(name);
      const key = dir.toLowerCase();
      if (used.has(key) && used.get(key) !== name) {
        const hash = crypto.createHash("sha1").update(name).digest("hex").slice(0, 6);
        dir = `${dir}-${hash}`;
      }
      used.set(dir.toLowerCase(), name);
      const href = `/${section}/${encodeURIComponent(dir)}/`;
      return { name, dir, href, posts };
    });

  return {
    list,
    byName: new Map(list.map((item) => [item.name, item]))
  };
}

function buildTaxonomies(posts) {
  const categoryMap = new Map();
  const tagMap = new Map();

  for (const post of posts) {
    if (post.category) {
      if (!categoryMap.has(post.category)) categoryMap.set(post.category, []);
      categoryMap.get(post.category).push(post);
    }
    for (const tag of post.tags) {
      if (!tagMap.has(tag)) tagMap.set(tag, []);
      tagMap.get(tag).push(post);
    }
  }

  return {
    categories: buildTaxonomy(categoryMap, "categories"),
    tags: buildTaxonomy(tagMap, "tags")
  };
}

function renderNav(active) {
  return NAV_ITEMS.map(
    (item) =>
      `<a href="${item.href}"${item.key === active ? ' class="active" aria-current="page"' : ""}>${item.label}</a>`
  ).join("");
}

function layout({ site, title = "", description = "", canonicalPath = "", active = "", body = "", type = "website" }) {
  const fullTitle = title ? `${title} · ${site.title}` : site.title;
  const desc = description || site.description || "";
  const canonical = canonicalPath ? absoluteUrl(site, canonicalPath) : "";
  const year = new Date().getFullYear();
  const github = site.github
    ? `<a href="${escapeHtml(site.github)}" target="_blank" rel="noopener noreferrer">GitHub</a>`
    : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(desc)}">
  <meta name="theme-color" content="#f6f4ef" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#17171a" media="(prefers-color-scheme: dark)">
  <meta property="og:title" content="${escapeHtml(fullTitle)}">
  <meta property="og:description" content="${escapeHtml(desc)}">
  <meta property="og:type" content="${escapeHtml(type)}">
  ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ""}
  <link rel="stylesheet" href="${ASSET_URLS.get("site.css")}">
</head>
<body>
  <a class="skip-link" href="#main">跳到正文</a>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">${escapeHtml(site.title)}</a>
      <nav class="site-nav" aria-label="主导航">${renderNav(active)}</nav>
    </div>
  </header>
  ${body}
  <footer class="site-footer">
    <div class="container footer-inner">
      <span>© ${year} ${escapeHtml(site.author || site.title)}</span>
      <span class="footer-links">${github}<span>由 Node.js 生成</span></span>
    </div>
  </footer>
</body>
</html>
`;
}

function taxonomyLink(term, taxonomy, ctx, { link = true } = {}) {
  if (!term) return "";
  if (!link || !taxonomy) return `<span>${escapeHtml(term)}</span>`;
  const item = taxonomy.byName.get(term);
  if (!item) return `<span>${escapeHtml(term)}</span>`;
  return `<a href="${item.href}">${escapeHtml(term)}</a>`;
}

function renderArticle(post, ctx, options = {}) {
  const links = options.links !== false;
  const cover = safeCover(post.cover);
  const coverSrc = displayImageUrl(cover, ctx?.galleryThumbs);
  const category = post.category
    ? `<span class="meta-sep">·</span> ${taxonomyLink(post.category, ctx?.categories, ctx, { link: links })}`
    : "";
  const tags = post.tags.length
    ? `<div class="tags">${post.tags
        .map((tag) => taxonomyLink(tag, ctx?.tags, ctx, { link: links }))
        .join("")}</div>`
    : "";

  return `<article class="post">
  <header class="post-header">
    <div class="post-meta">
      <time datetime="${escapeHtml(post.date)}">${escapeHtml(displayDate(post.date))}</time>
      ${category}
      ${post.pinned ? '<span class="pin-badge">置顶</span>' : ""}
    </div>
    <h1 class="post-title">${escapeHtml(post.title)}</h1>
    ${tags}
  </header>
  ${
    cover
      ? `<figure class="post-cover"><img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(post.title)} 封面"></figure>`
      : ""
  }
  <div class="prose">${renderContentWithThumbs(post.content, ctx)}</div>
</article>`;
}

function renderPostCards(posts, ctx) {
  if (!posts.length) {
    return '<p class="empty">这里还没有文章。</p>';
  }

  return `<div class="post-list">${posts
    .map((post) => {
      const cover = safeCover(post.cover);
      const coverSrc = displayImageUrl(cover, ctx?.galleryThumbs);
      const href = `/posts/${encodeURIComponent(post.slug)}/`;
      const category = post.category
        ? `<span class="meta-sep">·</span> ${taxonomyLink(post.category, ctx.categories, ctx)}`
        : "";
      const tags = post.tags.length
        ? `<div class="tags">${post.tags.map((tag) => taxonomyLink(tag, ctx.tags, ctx)).join("")}</div>`
        : "";
      const summary = postSummary(post);
      const pin = post.pinned ? '\n      <span class="pin-badge">置顶</span>' : "";
      const summaryHtml = summary ? `\n    <p class="post-card-summary">${escapeHtml(summary)}</p>` : "";
      const tagsHtml = tags ? `\n    ${tags}` : "";
      return `<article class="post-card${cover ? " has-cover" : ""}">${
        cover
          ? `\n  <a class="post-card-cover" href="${href}" aria-label="${escapeHtml(post.title)}"><img src="${escapeHtml(coverSrc)}" alt="" loading="lazy"></a>`
          : ""
      }
  <div class="post-card-body">
    <div class="post-meta">
      <time datetime="${escapeHtml(post.date)}">${escapeHtml(displayDate(post.date))}</time>${category}${pin}
    </div>
    <h2 class="post-card-title"><a href="${href}">${escapeHtml(post.title)}</a></h2>${summaryHtml}${tagsHtml}
  </div>
</article>`;
    })
    .join("\n")}</div>`;
}

function renderHome(posts, site, ctx) {
  const heroDesc = site.subtitle || site.description;
  const avatar = safeSiteImage(site.avatar);
  const avatarAlt = site.author ? `${site.author}的头像` : `${site.title}的头像`;
  const heroProfile = avatar
    ? `<div class="hero-profile">
      <img class="hero-avatar" src="${escapeHtml(avatar)}" alt="${escapeHtml(avatarAlt)}" width="168" height="168">
      ${
        site.github
          ? `<a class="hero-github" href="${escapeHtml(site.github)}" target="_blank" rel="noopener noreferrer">GitHub <span aria-hidden="true">↗</span></a>`
          : ""
      }
    </div>`
    : "";
  const body = `<main id="main" class="container">
  <section class="hero">
    <div class="hero-intro">
      ${heroProfile}
      <div class="hero-copy">
        ${site.author ? `<p class="hero-kicker">${escapeHtml(site.author)} · 个人博客</p>` : '<p class="hero-kicker">个人博客</p>'}
        <h1>${escapeHtml(site.title)}</h1>
        ${heroDesc ? `<p class="hero-desc">${escapeHtml(heroDesc)}</p>` : ""}
      </div>
    </div>
  </section>
  <section class="home-posts" aria-label="文章列表">
    <div class="section-heading"><h2>最新文章</h2><span>${posts.length} 篇</span></div>
    ${renderPostCards(posts, ctx)}
  </section>
</main>`;
  return layout({ site, title: "", description: site.description, canonicalPath: "/", active: "home", body });
}

function renderPostPage(post, site, ctx) {
  const body = `<main id="main" class="container narrow">
  ${renderArticle(post, ctx)}
  <p class="back-link"><a href="/">← 返回首页</a></p>
</main>`;
  return layout({
    site,
    title: post.title,
    description: postSummary(post),
    canonicalPath: `/posts/${encodeURIComponent(post.slug)}/`,
    active: "",
    body,
    type: "article"
  });
}

function buildArchiveGroups(posts) {
  const yearMap = new Map();
  for (const post of posts) {
    const date = String(post.date ?? "");
    const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
    const yearKey = hasDate ? date.slice(0, 4) : "undated";
    const monthKey = hasDate ? date.slice(0, 7) : "undated";
    if (!yearMap.has(yearKey)) yearMap.set(yearKey, new Map());
    const months = yearMap.get(yearKey);
    if (!months.has(monthKey)) months.set(monthKey, []);
    months.get(monthKey).push(post);
  }

  const sortKeysDesc = (a, b) => {
    if (a === "undated" && b === "undated") return 0;
    if (a === "undated") return 1;
    if (b === "undated") return -1;
    return b.localeCompare(a);
  };

  const years = [...yearMap.entries()]
    .map(([yearKey, monthMap]) => {
      const months = [...monthMap.entries()]
        .map(([monthKey, monthPosts]) => ({
          key: monthKey,
          label: monthKey === "undated" ? "未注明月份" : `${Number(monthKey.slice(5, 7))} 月`,
          domId: monthKey === "undated" ? `archive-month-${yearKey}-undated` : `archive-month-${monthKey}`,
          posts: monthPosts,
          count: monthPosts.length
        }))
        .sort((a, b) => sortKeysDesc(a.key, b.key));
      return {
        key: yearKey,
        label: yearKey === "undated" ? "未注明日期" : yearKey,
        months,
        count: months.reduce((total, month) => total + month.count, 0)
      };
    })
    .sort((a, b) => sortKeysDesc(a.key, b.key));

  return { years };
}

function pickArchiveSelection(groups, now = new Date()) {
  const validYears = groups.years.filter((year) => /^\d{4}$/.test(year.key));
  const currentYear = String(now.getFullYear());
  const currentMonth = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const defaultMonth = (year, preferredMonth = "") => {
    return (
      year.months.find((month) => month.key === preferredMonth) ||
      year.months.find((month) => /^\d{4}-\d{2}$/.test(month.key)) ||
      year.months[0] ||
      null
    );
  };

  const currentYearGroup = validYears.find((year) => year.key === currentYear);
  if (currentYearGroup) {
    const month = defaultMonth(currentYearGroup, currentMonth);
    if (month) return { yearKey: currentYearGroup.key, monthKey: month.key };
  }

  for (const year of validYears) {
    const month = defaultMonth(year);
    if (month) return { yearKey: year.key, monthKey: month.key };
  }

  const fallbackYear = groups.years[0];
  if (fallbackYear && fallbackYear.months[0]) {
    return { yearKey: fallbackYear.key, monthKey: fallbackYear.months[0].key };
  }
  return null;
}

function renderArchiveJump(groups, selected) {
  const jumpYears = groups.years
    .filter((year) => /^\d{4}$/.test(year.key))
    .map((year) => ({
      ...year,
      months: year.months.filter((month) => /^\d{4}-\d{2}$/.test(month.key))
    }))
    .filter((year) => year.months.length > 0);

  const yearsHtml = jumpYears
    .map((year) => {
      const expanded = Boolean(selected && selected.yearKey === year.key);
      const monthsHtml = year.months
        .map((month) => {
          const active = Boolean(expanded && selected.monthKey === month.key);
          return `<button type="button" class="archive-jump-month${active ? " is-active" : ""}" data-jump-year="${escapeHtml(year.key)}" data-jump-month="${escapeHtml(month.key)}"${active ? ' aria-current="date"' : ""}><span>${escapeHtml(month.label)}</span><span class="archive-jump-month-count">${month.count}</span></button>`;
        })
        .join("\n          ");
      return `<div class="archive-jump-year">
        <button type="button" class="archive-jump-year-btn" data-jump-year="${escapeHtml(year.key)}" aria-expanded="${expanded ? "true" : "false"}" aria-controls="archive-jump-months-${escapeHtml(year.key)}">
          <span class="archive-jump-year-label">${escapeHtml(year.label)}</span>
          <span class="archive-jump-year-count">${year.count}</span>
          <span class="archive-caret" aria-hidden="true"></span>
        </button>
        <div class="archive-jump-months" id="archive-jump-months-${escapeHtml(year.key)}"${expanded ? "" : " hidden"}>
          ${monthsHtml}
        </div>
      </div>`;
    })
    .join("\n      ");

  return `<details class="archive-jump">
    <summary class="archive-jump-summary"><span>拾光导航</span><span class="archive-caret" aria-hidden="true"></span></summary>
    <div class="archive-jump-body">
      ${yearsHtml || '<p class="archive-jump-empty">还没有可跳转的年月。</p>'}
    </div>
  </details>`;
}

function renderArchivePage(posts, site) {
  const groups = buildArchiveGroups(posts);
  const selected = pickArchiveSelection(groups);

  const yearsHtml = groups.years
    .map((year) => {
      const yearOpen = Boolean(selected && selected.yearKey === year.key);
      const monthsHtml = year.months
        .map((month) => {
          const monthOpen = Boolean(yearOpen && selected.monthKey === month.key);
          const listHtml = month.posts
            .map((post) => {
              const category = post.category ? `<span class="archive-category">${escapeHtml(post.category)}</span>` : "";
              return `<li><time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date ? post.date.slice(5) : "--")}</time><a href="/posts/${encodeURIComponent(post.slug)}/">${escapeHtml(post.title)}</a>${category}</li>`;
            })
            .join("\n            ");
          return `<details class="archive-month" id="${escapeHtml(month.domId)}" data-archive-month="${escapeHtml(month.key)}" name="archive-months-${escapeHtml(year.key)}"${monthOpen ? " open" : ""}>
          <summary class="archive-month-summary">
            <span class="archive-month-label">${escapeHtml(month.label)}</span>
            <span class="archive-month-count">${month.count} 篇</span>
            <span class="archive-caret" aria-hidden="true"></span>
          </summary>
          <ul class="archive-list">
            ${listHtml}
          </ul>
        </details>`;
        })
        .join("\n        ");
      return `<details class="archive-year" data-archive-year="${escapeHtml(year.key)}" name="archive-years"${yearOpen ? " open" : ""}>
        <summary class="archive-year-summary">
          <span class="archive-year-label">${escapeHtml(year.label)}</span>
          <span class="archive-year-count">${year.count} 篇</span>
          <span class="archive-caret" aria-hidden="true"></span>
        </summary>
        <div class="archive-year-body">
        ${monthsHtml}
        </div>
      </details>`;
    })
    .join("\n    ");

  const body = `<main id="main" class="container archive-container" data-archive-page>
  <header class="page-head">
    <p class="page-kicker">Archive</p>
    <h1>归档</h1>
    <p>按年份和月份整理，共 ${posts.length} 篇文章。</p>
  </header>
  ${
    posts.length
      ? `<div class="archive-layout">
    ${renderArchiveJump(groups, selected)}
    <div class="archive-content" aria-label="文章归档">
      ${yearsHtml}
    </div>
  </div>`
      : '<p class="empty">还没有文章。</p>'
  }
</main>
<script src="${ASSET_URLS.get("archive.js")}" defer></script>`;
  return layout({
    site,
    title: "归档",
    description: `全部文章按年份和月份归档，共 ${posts.length} 篇。`,
    canonicalPath: "/archive/",
    active: "archive",
    body
  });
}

function renderGalleryPage(gallery, site) {
  const categoryList = Array.isArray(gallery.categories) ? gallery.categories : [];
  const photos = Array.isArray(gallery.photos) ? gallery.photos : [];
  const groups = new Map();
  for (const category of categoryList) groups.set(category, []);
  for (const photo of photos) {
    if (!groups.has(photo.category)) groups.set(photo.category, []);
    groups.get(photo.category).push(photo);
  }
  const visibleGroups = [...groups.entries()]
    .map(([category, items]) => [
      category,
      items
        .map((photo) => {
          const originalUrl = safeGalleryImage(photo.url);
          if (!originalUrl) return null;
          const thumbUrl = safeGalleryImage(photo.thumb) || originalUrl;
          const tags = Array.isArray(photo.tags) ? photo.tags.map((tag) => String(tag)).filter(Boolean) : [];
          return { ...photo, originalUrl, thumbUrl, tags };
        })
        .filter(Boolean)
    ])
    .filter(([, items]) => items.length > 0);
  const totalVisible = visibleGroups.reduce((total, [, items]) => total + items.length, 0);

  const filtersHtml = visibleGroups.length
    ? `<div class="gallery-filters" role="group" aria-label="按分类筛选">
    <button type="button" class="gallery-filter is-active" data-gallery-filter="all" aria-pressed="true">全部 <span>${totalVisible}</span></button>
    ${visibleGroups
      .map(
        ([category, items]) =>
          `<button type="button" class="gallery-filter" data-gallery-filter="category:${escapeHtml(category)}" aria-pressed="false">${escapeHtml(category)} <span>${items.length}</span></button>`
      )
      .join("\n    ")}
  </div>`
    : "";

  const sectionsHtml = visibleGroups
    .map(([category, items]) => {
      const cards = items
        .map((photo) => {
          const alt = photo.tags.length ? `${photo.tags.join("、")} · ${category} 图库图片` : `${category} 图库图片`;
          const ariaLabel = photo.tags.length ? `查看原图：${photo.tags.join("、")}` : "查看原图";
          return `<figure class="gallery-card" data-gallery-category="${escapeHtml(category)}" data-gallery-tags="${escapeHtml(JSON.stringify(photo.tags))}" data-gallery-description="${escapeHtml(photo.description || "")}" data-gallery-date="${escapeHtml(photo.date || "")}">
        <a class="gallery-card-image" href="${escapeHtml(photo.originalUrl)}" target="_blank" rel="noopener noreferrer" data-gallery-lightbox aria-label="${escapeHtml(ariaLabel)}">
          <img src="${escapeHtml(photo.thumbUrl)}" alt="${escapeHtml(alt)}" decoding="async">
        </a>
      </figure>`;
        })
        .filter(Boolean)
        .join("\n      ");
      return `<section class="gallery-section" data-gallery-category="${escapeHtml(category)}" data-gallery-count="${items.length}">
    <div class="section-heading"><h2>${escapeHtml(category)}</h2><span class="gallery-section-count">${items.length} 张</span></div>
    <div class="gallery-grid">
      ${cards}
    </div>
  </section>`;
    })
    .join("\n  ");

  const body = `<main id="main" class="container" data-gallery-page>
  <header class="page-head">
    <p class="page-kicker">Gallery</p>
    <h1>图库</h1>
    <p>按分类整理，共 ${totalVisible} 张图片。</p>
  </header>
  ${
    visibleGroups.length
      ? `${filtersHtml}
  <div class="gallery-tag-filters" id="gallery-tag-filters" role="group" aria-label="按标签筛选" hidden></div>
  <div class="gallery-sections" id="gallery-sections">
  ${sectionsHtml}
  </div>
  <div class="gallery-viewer" id="gallery-viewer" hidden>
    <section class="gallery-viewer-panel" role="dialog" aria-modal="true" aria-label="图库图片查看器">
      <header class="gallery-viewer-top">
        <div class="gallery-viewer-counter">
          <span id="gallery-viewer-index">1 / 1</span>
          <span class="gallery-viewer-divider" aria-hidden="true">·</span>
          <span id="gallery-viewer-size" class="gallery-viewer-size">读取中…</span>
        </div>
        <button type="button" class="gallery-viewer-close" id="gallery-viewer-close" aria-label="关闭图片查看器" title="关闭">×</button>
      </header>
      <div class="gallery-viewer-stage-wrap">
        <div class="gallery-viewer-stage" id="gallery-viewer-stage">
          <div class="gallery-viewer-canvas" id="gallery-viewer-canvas">
            <img id="gallery-viewer-image" alt="" draggable="false" hidden>
            <p class="gallery-viewer-status" id="gallery-viewer-status" role="status">正在加载原图…</p>
          </div>
        </div>
        <button type="button" class="gallery-viewer-nav is-prev" id="gallery-viewer-prev" aria-label="上一张" title="上一张">‹</button>
        <button type="button" class="gallery-viewer-nav is-next" id="gallery-viewer-next" aria-label="下一张" title="下一张">›</button>
      </div>
      <footer class="gallery-viewer-footer">
        <div class="gallery-viewer-info">
          <div class="gallery-viewer-tags" id="gallery-viewer-tags" hidden></div>
          <p class="gallery-viewer-description" id="gallery-viewer-description" hidden></p>
          <div class="gallery-viewer-meta" id="gallery-viewer-meta" hidden></div>
        </div>
        <div class="gallery-viewer-toolbar" role="group" aria-label="图片缩放与原始文件">
          <button type="button" class="gallery-viewer-tool" id="gallery-viewer-zoom-out" aria-label="缩小" title="缩小">−</button>
          <button type="button" class="gallery-viewer-zoom" id="gallery-viewer-zoom-reset" title="点击恢复 100%">100%</button>
          <button type="button" class="gallery-viewer-tool" id="gallery-viewer-zoom-in" aria-label="放大" title="放大">+</button>
          <span class="gallery-viewer-tool-divider" aria-hidden="true"></span>
          <a class="gallery-viewer-original" id="gallery-viewer-original" href="#" target="_blank" rel="noopener noreferrer">原图 <span aria-hidden="true">↗</span></a>
        </div>
      </footer>
    </section>
  </div>`
      : '<p class="empty">图库里还没有图片。</p>'
  }
</main>
<script src="${ASSET_URLS.get("gallery.js")}" defer></script>`;
  return layout({
    site,
    title: "图库",
    description: `全部图片按分类整理，共 ${totalVisible} 张。`,
    canonicalPath: "/gallery/",
    active: "gallery",
    body
  });
}

function renderPostMonthFolds(groups, selected, ctx) {
  return groups.years
    .map((year) => {
      const yearOpen = Boolean(selected && selected.yearKey === year.key);
      const monthsHtml = year.months
        .map((month) => {
          const monthOpen = Boolean(yearOpen && selected.monthKey === month.key);
          return `<details class="archive-month" data-archive-month="${escapeHtml(month.key)}" name="term-months-${escapeHtml(year.key)}"${monthOpen ? " open" : ""}>
          <summary class="archive-month-summary">
            <span class="archive-month-label">${escapeHtml(month.label)}</span>
            <span class="archive-month-count">${month.count} 篇</span>
            <span class="archive-caret" aria-hidden="true"></span>
          </summary>
          <div class="archive-month-body">
            ${renderPostCards(month.posts, ctx)}
          </div>
        </details>`;
        })
        .join("\n        ");
      return `<details class="archive-year" data-archive-year="${escapeHtml(year.key)}" name="term-years"${yearOpen ? " open" : ""}>
        <summary class="archive-year-summary">
          <span class="archive-year-label">${escapeHtml(year.label)}</span>
          <span class="archive-year-count">${year.count} 篇</span>
          <span class="archive-caret" aria-hidden="true"></span>
        </summary>
        <div class="archive-year-body">
        ${monthsHtml}
        </div>
      </details>`;
    })
    .join("\n    ");
}

function renderTermListPage(taxonomy, site, options) {
  const { title, kicker, active, canonicalPath, emptyText } = options;
  const items = taxonomy.list
    .map(
      (item) => `<li>
      <a href="${item.href}">${escapeHtml(item.name)}</a>
      <span>${item.posts.length} 篇</span>
    </li>`
    )
    .join("\n");
  const body = `<main id="main" class="container narrow">
  <header class="page-head">
    <p class="page-kicker">${escapeHtml(kicker)}</p>
    <h1>${escapeHtml(title)}</h1>
    <p>共 ${taxonomy.list.length} 个${escapeHtml(title)}。</p>
  </header>
  ${taxonomy.list.length ? `<ul class="term-list">${items}</ul>` : `<p class="empty">${escapeHtml(emptyText)}</p>`}
</main>`;
  return layout({ site, title, description: `${title}列表`, canonicalPath, active, body });
}

function renderTermPage(item, taxonomy, site, ctx, options) {
  const { kicker, active, backHref, backLabel } = options;
  const groups = buildArchiveGroups(item.posts);
  const selected = pickArchiveSelection(groups);
  const body = `<main id="main" class="container archive-container" data-archive-page>
  <header class="page-head">
    <p class="page-kicker">${escapeHtml(kicker)}</p>
    <h1>${escapeHtml(item.name)}</h1>
    <p>共 ${item.posts.length} 篇文章。</p>
  </header>
  ${
    item.posts.length
      ? `<div class="archive-layout">
    ${renderArchiveJump(groups, selected)}
    <div class="archive-content" aria-label="文章列表">
      ${renderPostMonthFolds(groups, selected, ctx)}
    </div>
  </div>`
      : '<p class="empty">这个分类下还没有文章。</p>'
  }
  <p class="back-link"><a href="${backHref}">← ${escapeHtml(backLabel)}</a></p>
</main>
<script src="${ASSET_URLS.get("archive.js")}" defer></script>`;
  return layout({
    site,
    title: `${kicker}：${item.name}`,
    description: `${item.name}相关的文章列表，共 ${item.posts.length} 篇。`,
    canonicalPath: item.href,
    active,
    body
  });
}

function renderAboutPage(content, site) {
  const body = `<main id="main" class="container narrow">
  <article class="post about-page">
    <header class="post-header">
      <p class="page-kicker">About</p>
      <h1 class="post-title">关于</h1>
    </header>
    <div class="prose">${renderMarkdown(content)}</div>
  </article>
</main>`;
  return layout({ site, title: "关于", description: `关于 ${site.title}`, canonicalPath: "/about/", active: "about", body });
}

function renderSearchPage(site) {
  const body = `<main id="main" class="container narrow" data-search-page data-index="/search-index.json">
  <header class="page-head">
    <p class="page-kicker">Search</p>
    <h1>搜索</h1>
    <p>输入关键词，查找标题、摘要、分类、标签和正文中的内容。</p>
  </header>
  <form id="search-form" class="search-form" role="search">
    <label class="sr-only" for="search-input">搜索关键词</label>
    <input id="search-input" name="q" type="search" placeholder="例如：Node、随笔、学习…" autocomplete="off">
    <button type="submit">搜索</button>
  </form>
  <p id="search-status" class="search-status" aria-live="polite"></p>
  <div id="search-results" class="search-results"></div>
  <noscript><p class="empty">站内搜索需要启用 JavaScript。</p></noscript>
</main>`;
  return layout({
    site,
    title: "搜索",
    description: "搜索站内文章",
    canonicalPath: "/search/",
    active: "search",
    body: `${body}\n<script src="${ASSET_URLS.get("site.js")}" defer></script>`
  });
}

function renderFriendList(friends) {
  if (!friends.length) {
    return '<p class="empty">还没有收录友链，欢迎申请成为第一个朋友。</p>';
  }

  return `<div class="friend-list">${friends
    .map((friend) => {
      const url = safeExternalUrl(friend.url);
      const avatar = safeFriendAvatar(friend.avatar);
      const initial = Array.from(friend.name)[0] || "友";
      const avatarHtml = avatar
        ? `<img class="friend-avatar" src="${escapeHtml(avatar)}" alt="${escapeHtml(friend.name)}的头像" loading="lazy">`
        : `<span class="friend-avatar-fallback" aria-hidden="true">${escapeHtml(initial)}</span>`;
      const inner = `${avatarHtml}<span class="friend-card-body"><span class="friend-card-name">${escapeHtml(friend.name)}</span>${
        friend.description ? `<span class="friend-card-desc">${escapeHtml(friend.description)}</span>` : ""
      }</span>`;
      return url
        ? `<a class="friend-card" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        : `<div class="friend-card">${inner}</div>`;
    })
    .join("\n")}</div>`;
}

function renderFriendsPage(friendsConfig, site) {
  const repository = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(friendsConfig.repository)
    ? friendsConfig.repository
    : "";
  const friends = friendsConfig.friends;
  const recordsUrl = repository
    ? `https://github.com/${repository}/issues?q=${encodeURIComponent("is:issue 友链申请")}`
    : "";
  const siteAddress = absoluteUrl(site, "/");
  const avatar = safeSiteImage(site.avatar);
  const avatarUrl = avatar ? (/^https?:\/\//i.test(avatar) ? avatar : absoluteUrl(site, avatar)) : "";
  const infoRows = [
    ["名称", site.title],
    ["地址", siteAddress],
    ["头像", avatarUrl],
    ["简介", site.description]
  ]
    .map(
      ([label, value]) =>
        `<li class="site-info-row"><span class="info-label">${escapeHtml(label)}</span><span class="info-value">${
          value ? escapeHtml(value) : '<span class="info-empty">（未设置）</span>'
        }</span>${
          value
            ? `<button type="button" class="copy-btn" data-copy-value="${escapeHtml(value)}">复制</button>`
            : '<span aria-hidden="true"></span>'
        }</li>`
    )
    .join("\n");
  const actions = `<div class="friends-actions">${
    recordsUrl
      ? `<a class="friend-action-btn" href="${escapeHtml(recordsUrl)}" target="_blank" rel="noopener noreferrer">申请记录 <span aria-hidden="true">↗</span></a>`
      : ""
  }<button type="button" class="friend-action-btn primary" id="friend-apply-toggle" aria-expanded="false" aria-controls="friend-apply">+ 申请友链</button></div>`;
  const submitButton = repository
    ? '<button type="submit" class="friend-submit-btn">前往 GitHub 提交申请 <span aria-hidden="true">↗</span></button>'
    : "";
  const body = `<main id="main" class="container narrow" data-friends-page data-repository="${escapeHtml(repository)}">
  <header class="page-head friends-head">
    <div>
      <p class="page-kicker">Friends</p>
      <h1>交换友链</h1>
      <p>欢迎交换友链。可以先复制本站信息，再提交你的站点资料。</p>
    </div>
    ${actions}
  </header>
  <section class="friends-directory" aria-label="友链列表">
    <div class="section-heading"><h2>我的朋友们</h2><span>${friends.length} 位</span></div>
    ${renderFriendList(friends)}
  </section>
  <section class="friends-card" aria-labelledby="site-info-title">
    <div class="friends-card-head"><h2 id="site-info-title">本站信息</h2><p>欢迎将本站加入友链，点击单项即可复制</p></div>
    <ul class="site-info-list">
      ${infoRows}
    </ul>
  </section>
  <section id="friend-apply" class="friends-card friends-apply" aria-labelledby="friend-apply-title" hidden>
    <div class="friends-card-head"><h2 id="friend-apply-title">填写你的站点信息</h2><p>填写后点击「前往 GitHub 提交申请」，会自动预填 Issue 内容，确认即可提交给我审核。</p></div>
    <form id="friend-apply-form" class="friends-form" novalidate>
      <div class="friends-form-grid">
        <label class="friends-field"><span>名称 <em class="required">*</em></span><input id="friend-name" type="text" maxlength="60" placeholder="例如：我的小站" autocomplete="off"></label>
        <label class="friends-field"><span>地址 <em class="required">*</em></span><input id="friend-url" type="url" maxlength="300" placeholder="https://your-site.com" autocomplete="off" spellcheck="false"></label>
        <label class="friends-field"><span>头像 <small>（可选）</small></span><input id="friend-avatar" type="url" maxlength="300" placeholder="https://your-site.com/avatar.png" autocomplete="off" spellcheck="false"></label>
        <label class="friends-field"><span>简介 <em class="required">*</em></span><input id="friend-description" type="text" maxlength="200" placeholder="一句话介绍你的站点" autocomplete="off"></label>
      </div>
      <p id="friend-form-message" class="friend-form-message" role="status" aria-live="polite"></p>
      <div class="friends-form-actions">
        <button type="button" id="friend-copy-btn" class="friend-copyall-btn">仅复制申请文本</button>
        ${submitButton}
      </div>
    </form>
  </section>
</main>`;
  return layout({
    site,
    title: "交换友链",
    description: "友情链接与友链申请",
    canonicalPath: "/friends/",
    active: "friends",
    body: `${body}\n<script src="${ASSET_URLS.get("friends.js")}" defer></script>`
  });
}

function render404Page(site, ctx) {
  const body = `<main id="main" class="container narrow">
  <section class="error-page">
    <p class="page-kicker">404</p>
    <h1>页面不存在</h1>
    <p>你访问的页面可能已经被移动或删除。</p>
    <p><a class="text-link" href="/">返回首页</a></p>
  </section>
</main>`;
  return layout({ site, title: "页面不存在", description: "页面不存在", canonicalPath: "", active: "", body });
}

function buildSearchIndex(posts, ctx) {
  return {
    generatedAt: new Date().toISOString(),
    items: posts.map((post) => ({
      title: post.title,
      url: `/posts/${encodeURIComponent(post.slug)}/`,
      date: post.date,
      category: post.category,
      tags: post.tags,
      summary: postSummary(post),
      content: markdownToPlainText(post.content)
    }))
  };
}

export function extractUploadRefs(text) {
  const refs = new Set();
  const regex = /\/uploads\/[A-Za-z0-9._\-\/]+/g;
  let match;
  while ((match = regex.exec(String(text ?? ""))) !== null) {
    const ref = match[0].replace(/[.,;:]+$/g, "");
    if (!ref.startsWith("/uploads/") || ref.includes("..")) continue;
    refs.add(ref);
  }
  return [...refs];
}

async function writeOut(staging, relativePath, content) {
  const target = path.join(staging, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
}

const RETRYABLE_FS_CODES = new Set(["EBUSY", "EPERM", "EACCES", "EMFILE", "ENFILE", "ENOTEMPTY"]);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retryFs(operation, attempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!error || !RETRYABLE_FS_CODES.has(error.code) || attempt === attempts - 1) throw error;
      await delay(60 * 2 ** attempt);
    }
  }
  throw lastError;
}

function pathKey(relativePath) {
  const normalized = path.normalize(relativePath);
  return process.platform === "win32" || process.platform === "darwin" ? normalized.toLowerCase() : normalized;
}

async function walkTree(root, current = root, files = [], dirs = []) {
  let entries;
  try {
    entries = await readdir(current, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") return { files, dirs };
    throw error;
  }

  for (const entry of entries) {
    const absolute = path.join(current, entry.name);
    const relative = path.relative(root, absolute);
    if (entry.isDirectory()) {
      dirs.push(relative);
      await walkTree(root, absolute, files, dirs);
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return { files, dirs };
}

async function syncDirectoryContents(sourceDir, targetDir) {
  const source = await walkTree(sourceDir);
  await mkdir(targetDir, { recursive: true });
  const target = await walkTree(targetDir);

  const sourceFiles = new Set(source.files.map(pathKey));
  const sourceDirs = new Set(source.dirs.map(pathKey));

  for (const file of target.files) {
    if (!sourceFiles.has(pathKey(file))) {
      await retryFs(() => rm(path.join(targetDir, file), { force: true }));
    }
  }

  const obsoleteDirs = target.dirs
    .filter((dir) => !sourceDirs.has(pathKey(dir)))
    .sort((a, b) => b.split(path.sep).length - a.split(path.sep).length);
  for (const dir of obsoleteDirs) {
    await retryFs(() => rm(path.join(targetDir, dir), { recursive: true, force: true }));
  }

  for (const dir of source.dirs) {
    const targetPath = path.join(targetDir, dir);
    try {
      const info = await stat(targetPath);
      if (info.isFile()) await retryFs(() => rm(targetPath, { force: true }));
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
  }

  const orderedDirs = [...source.dirs].sort((a, b) => a.split(path.sep).length - b.split(path.sep).length);
  for (const dir of orderedDirs) {
    await mkdir(path.join(targetDir, dir), { recursive: true });
  }

  for (const file of source.files) {
    const destination = path.join(targetDir, file);
    await mkdir(path.dirname(destination), { recursive: true });
    await retryFs(() => copyFile(path.join(sourceDir, file), destination));
  }
}

async function replaceDocsDirectory(staging, backup) {
  let movedOld = false;
  try {
    if (existsSync(DOCS_DIR)) {
      await retryFs(() => rename(DOCS_DIR, backup));
      movedOld = true;
    }
    await retryFs(() => rename(staging, DOCS_DIR));
    if (movedOld) await rm(backup, { recursive: true, force: true }).catch(() => {});
    return "swap";
  } catch (renameError) {
    // 快速换目录失败时先恢复旧目录。若旧目录已经被移走，则尝试移回原处；
    // 如果恢复失败，必须保留 backup 目录，避免丢失唯一一份旧站点。
    if (movedOld && existsSync(backup)) {
      try {
        if (existsSync(DOCS_DIR)) await retryFs(() => rm(DOCS_DIR, { recursive: true, force: true }));
        await retryFs(() => rename(backup, DOCS_DIR));
        movedOld = false;
      } catch (restoreError) {
        const failure = new Error(`更新 docs 失败，并且自动恢复旧站点目录也失败了。旧站点备份保留在：${backup}`, {
          cause: restoreError
        });
        failure.code = restoreError && restoreError.code;
        throw failure;
      }
    }

    if (!existsSync(staging)) throw renameError;

    // Windows 下 docs 可能被其他程序作为当前目录或打开着，导致整目录改名失败；
    // 此时先复制一份备份，再逐个文件原地同步，不要求重命名 docs 目录本身。
    let copiedBackup = false;
    if (existsSync(DOCS_DIR)) {
      await rm(backup, { recursive: true, force: true }).catch(() => {});
      try {
        await cp(DOCS_DIR, backup, { recursive: true });
        copiedBackup = true;
      } catch (backupError) {
        await rm(backup, { recursive: true, force: true }).catch(() => {});
        const failure = new Error(`无法更新 docs 目录，也无法创建临时备份：${backupError.message}`, {
          cause: renameError
        });
        failure.code = backupError && backupError.code;
        throw failure;
      }
    }

    let syncError = null;
    let restoreFailed = false;
    try {
      await syncDirectoryContents(staging, DOCS_DIR);
    } catch (error) {
      syncError = error;
      if (copiedBackup) {
        try {
          await syncDirectoryContents(backup, DOCS_DIR);
        } catch {
          // 恢复备份失败时只报告原始同步错误，避免掩盖真正的失败原因
          restoreFailed = true;
        }
      }
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(() => {});
      if (copiedBackup && !restoreFailed) await rm(backup, { recursive: true, force: true }).catch(() => {});
    }

    if (syncError) {
      const backupNote = restoreFailed ? ` 自动恢复旧站点也失败了，旧站点备份保留在：${backup}` : "";
      const failure = new Error(
        `无法更新 docs 目录：${syncError.message}。它可能正被其他程序占用（例如终端当前目录、编辑器、本地预览服务或杀毒软件），请关闭占用后重试。${backupNote}`,
        { cause: syncError }
      );
      failure.code = syncError && syncError.code;
      throw failure;
    }
    return "sync";
  }
}

export async function buildSite() {
  const site = await loadSiteConfig();
  const about = await readAbout();
  const friendsConfig = await loadFriendsConfig();
  const gallery = await loadGalleryConfig();
  const { posts } = await listEntries();
  const ctx = { ...buildTaxonomies(posts), posts, galleryThumbs: buildGalleryThumbMap(gallery) };

  const staging = path.join(ROOT, `.docs-staging-${process.pid}-${Date.now()}`);
  const backup = path.join(ROOT, `.docs-backup-${process.pid}-${Date.now()}`);
  const warnings = [];
  const uploadRefs = new Set();

  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  await writeFile(path.join(staging, ".nojekyll"), "", "utf8");

  try {
    await cp(ASSETS_DIR, path.join(staging, "assets"), { recursive: true });

    await writeOut(staging, "index.html", renderHome(posts, site, ctx));
    await writeOut(staging, "archive/index.html", renderArchivePage(posts, site));
    await writeOut(
      staging,
      "categories/index.html",
      renderTermListPage(ctx.categories, site, {
        title: "分类",
        kicker: "Categories",
        active: "categories",
        canonicalPath: "/categories/",
        emptyText: "还没有分类。"
      })
    );
    await writeOut(
      staging,
      "tags/index.html",
      renderTermListPage(ctx.tags, site, {
        title: "标签",
        kicker: "Tags",
        active: "tags",
        canonicalPath: "/tags/",
        emptyText: "还没有标签。"
      })
    );
    await writeOut(staging, "search/index.html", renderSearchPage(site));
    await writeOut(staging, "about/index.html", renderAboutPage(about, site));
    await writeOut(staging, "friends/index.html", renderFriendsPage(friendsConfig, site));
    await writeOut(staging, "gallery/index.html", renderGalleryPage(gallery, site));
    await writeOut(staging, "404.html", render404Page(site, ctx));
    await writeOut(staging, "search-index.json", JSON.stringify(buildSearchIndex(posts, ctx)));

    for (const post of posts) {
      await writeOut(staging, `posts/${post.slug}/index.html`, renderPostPage(post, site, ctx));
      for (const ref of extractUploadRefs(post.content)) uploadRefs.add(ref);
      const coverRef = safeCover(post.cover);
      if (coverRef.startsWith("/uploads/")) uploadRefs.add(coverRef);
    }

    for (const category of ctx.categories.list) {
      const html = renderTermPage(category, ctx.categories, site, ctx, {
        kicker: "分类",
        active: "categories",
        backHref: "/categories/",
        backLabel: "全部分类"
      });
      await writeOut(staging, `categories/${category.dir}/index.html`, html);
    }

    for (const tag of ctx.tags.list) {
      const html = renderTermPage(tag, ctx.tags, site, ctx, {
        kicker: "标签",
        active: "tags",
        backHref: "/tags/",
        backLabel: "全部标签"
      });
      await writeOut(staging, `tags/${tag.dir}/index.html`, html);
    }

    for (const ref of extractUploadRefs(about)) uploadRefs.add(ref);
    const avatarRef = safeSiteImage(site.avatar);
    if (avatarRef.startsWith("/uploads/")) uploadRefs.add(avatarRef);
    for (const friend of friendsConfig.friends) {
      const friendAvatar = safeFriendAvatar(friend.avatar);
      if (friendAvatar.startsWith("/uploads/")) uploadRefs.add(friendAvatar);
    }
    for (const photo of gallery.photos) {
      const galleryImage = safeGalleryImage(photo.url);
      if (galleryImage.startsWith("/uploads/")) uploadRefs.add(galleryImage);
      const galleryThumb = safeGalleryImage(photo.thumb);
      if (galleryThumb.startsWith("/uploads/")) uploadRefs.add(galleryThumb);
    }

    const publishedUploadSources = [];
    for (const ref of uploadRefs) {
      const relative = ref.slice(1);
      const stagedSource = path.join(CONTENT_DIR, relative);
      const publishedSource = path.join(DOCS_DIR, relative);
      let source = "";
      let fromStaging = false;
      for (const [candidate, isStaging] of [
        [stagedSource, true],
        [publishedSource, false]
      ]) {
        try {
          const info = await stat(candidate);
          if (info.isFile()) {
            source = candidate;
            fromStaging = isStaging;
            break;
          }
        } catch {
          // 继续尝试下一个来源
        }
      }
      if (!source) {
        warnings.push(`引用的图片不存在：${ref}`);
        continue;
      }
      const target = path.join(staging, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, await readFile(source));
      if (fromStaging) publishedUploadSources.push(stagedSource);
    }

    await replaceDocsDirectory(staging, backup);

    for (const source of publishedUploadSources) {
      await rm(source, { force: true }).catch(() => {});
    }

    return {
      posts: posts.length,
      categories: ctx.categories.list.length,
      tags: ctx.tags.list.length,
      gallery: gallery.photos.length,
      uploadRefs: [...uploadRefs],
      warnings
    };
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

function previewShell(site, contentHtml) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>预览 · ${escapeHtml(site.title)}</title>
  <link rel="stylesheet" href="${ASSET_URLS.get("site.css")}">
</head>
<body class="preview-mode">
  <main class="container narrow">
    ${contentHtml}
  </main>
</body>
</html>`;
}

export function renderPostPreview(post, site, galleryThumbs = new Map()) {
  return previewShell(site, renderArticle(post, { galleryThumbs }, { links: false }));
}

export function renderAboutPreview(content, site) {
  const article = `<article class="post about-page">
  <header class="post-header">
    <p class="page-kicker">About</p>
    <h1 class="post-title">关于</h1>
  </header>
  <div class="prose">${renderMarkdown(content)}</div>
</article>`;
  return previewShell(site, article);
}
