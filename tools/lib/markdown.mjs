const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function sanitizeUrl(raw, options = {}) {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  if (/[\u0000-\u001f\u007f]/.test(url)) return "";
  const scheme = url.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name === "http" || name === "https") return url;
    if (!options.image && (name === "mailto" || name === "tel")) return url;
    return "";
  }
  if (url.startsWith("//")) return url;
  return url;
}

function renderInline(source, allowLinks = true, options = {}) {
  const tokens = [];
  const addToken = (html) => {
    const index = tokens.length;
    tokens.push(html);
    return `\uE000${index}\uE001`;
  };

  let text = String(source ?? "");

  // 行内代码优先保护，避免里面的符号被当作 Markdown 解析
  text = text.replace(/(`+)([\s\S]*?)\1/g, (whole, ticks, code) => {
    return addToken(`<code>${escapeHtml(code.trim())}</code>`);
  });

  if (allowLinks) {
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (whole, alt, rawUrl, title) => {
      const url = sanitizeUrl(rawUrl, { image: true });
      const cleanAlt = String(alt ?? "").replace(/\uE000\d+\uE001/g, "");
      if (!url) return escapeHtml(cleanAlt);
      const resolved = typeof options.resolveImageUrl === "function" ? options.resolveImageUrl(url) : url;
      const imageUrl = sanitizeUrl(resolved, { image: true }) || url;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return addToken(`<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(cleanAlt)}" loading="lazy"${titleAttr}>`);
    });

    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (whole, label, rawUrl, title) => {
      const url = sanitizeUrl(rawUrl);
      const labelHtml = renderInline(label, false, options);
      if (!url) return labelHtml;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      const external = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : "";
      return addToken(`<a href="${escapeHtml(url)}"${titleAttr}${external}>${labelHtml}</a>`);
    });
  }

  text = escapeHtml(text);
  text = text.replace(/\n/g, "<br>\n");

  text = text.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__(?=\S)([\s\S]*?\S)__/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^\w])\*(?=\S)([^*]*?\S)\*(?=[^\w]|$)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?=[^\w]|$)/g, "$1<em>$2</em>");
  text = text.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");

  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    text = text.split(`\uE000${i}\uE001`).join(tokens[i]);
  }
  return text;
}

function isBlank(line) {
  return /^[ \t]*$/.test(line);
}

function leadingIndent(line) {
  const indent = (line.match(/^[ \t]*/) || [""])[0];
  return indent.replace(/\t/g, "    ").length;
}

function matchListItem(line) {
  if (isBlank(line)) return null;
  const match = line.match(/^([ \t]*)([-+*]|\d+[.)])([ \t]+)([\s\S]*)$/);
  if (!match) return null;
  const marker = match[2];
  return {
    indent: leadingIndent(line),
    marker,
    ordered: /\d/.test(marker),
    gap: match[3],
    text: match[4]
  };
}

function isFenceStart(line) {
  return /^ {0,3}(`{3,}|~{3,})[ \t]*[A-Za-z0-9_+.#-]*[ \t]*$/.test(line);
}

function isFenceEnd(line, char, minLength) {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
  return Boolean(match && match[1][0] === char && match[1].length >= minLength);
}

function isHorizontalRule(line) {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
}

function isHeading(line) {
  return /^ {0,3}#{1,6}[ \t]+\S/.test(line);
}

function isBlockQuote(line) {
  return /^ {0,3}>/.test(line);
}

function splitTableRow(line) {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|")) value = value.slice(0, -1);
  return value.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function isTableSeparator(line) {
  if (!line || !line.includes("-")) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

function alignmentFor(cell) {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return "";
}

function renderTable(lines, start, options = {}) {
  const header = splitTableRow(lines[start]);
  const separators = splitTableRow(lines[start + 1]);
  const columns = header.length;
  const alignments = Array.from({ length: columns }, (_, index) => alignmentFor(separators[index] || ""));
  const rows = [];
  let i = start + 2;
  while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) {
    rows.push(splitTableRow(lines[i]));
    i += 1;
  }

  const cellHtml = (tag, content, index) => {
    const align = alignments[index] ? ` style="text-align:${alignments[index]}"` : "";
    return `<${tag}${align}>${renderInline(content ?? "", true, options)}</${tag}>`;
  };

  const thead = `<thead><tr>${header.map((cell, index) => cellHtml("th", cell, index)).join("")}</tr></thead>`;
  const tbody = rows.length
    ? `<tbody>${rows
        .map((row) => {
          const cells = Array.from({ length: columns }, (_, index) => cellHtml("td", row[index] ?? "", index));
          return `<tr>${cells.join("")}</tr>`;
        })
        .join("")}</tbody>`
    : "";

  return {
    html: `<div class="table-wrap"><table>${thead}${tbody}</table></div>`,
    next: i
  };
}

function dedentLine(line, columns) {
  let removed = 0;
  let index = 0;
  while (index < line.length && removed < columns) {
    const char = line[index];
    if (char === " ") {
      removed += 1;
      index += 1;
    } else if (char === "\t") {
      removed += 4;
      index += 1;
    } else {
      break;
    }
  }
  return line.slice(index);
}

function renderList(lines, start, options = {}) {
  const first = matchListItem(lines[start]);
  const baseIndent = first.indent;
  const ordered = first.ordered;
  const items = [];
  let i = start;

  while (i < lines.length) {
    if (isBlank(lines[i])) {
      let j = i;
      while (j < lines.length && isBlank(lines[j])) j += 1;
      const next = j < lines.length ? matchListItem(lines[j]) : null;
      if (next && next.indent === baseIndent && next.ordered === ordered) {
        i = j;
        continue;
      }
      break;
    }

    const marker = matchListItem(lines[i]);
    if (!marker || marker.indent !== baseIndent || marker.ordered !== ordered) break;

    const contentIndent = marker.indent + marker.marker.replace(/\t/g, "    ").length + marker.gap.replace(/\t/g, "    ").length;
    const contentLines = [marker.text];
    let j = i + 1;

    while (j < lines.length) {
      if (isBlank(lines[j])) {
        let k = j;
        while (k < lines.length && isBlank(lines[k])) k += 1;
        if (k >= lines.length) {
          j = k;
          break;
        }
        const nextItem = matchListItem(lines[k]);
        if (nextItem && nextItem.indent === baseIndent && nextItem.ordered === ordered) {
          j = k;
          break;
        }
        if (leadingIndent(lines[k]) >= contentIndent) {
          contentLines.push("");
          j = k;
          continue;
        }
        break;
      }

      const nextItem = matchListItem(lines[j]);
      if (nextItem && nextItem.indent <= baseIndent) break;
      if (!nextItem && leadingIndent(lines[j]) <= baseIndent) break;
      if (leadingIndent(lines[j]) < contentIndent) {
        // 缩进不足的懒续行：作为当前项的文字续行保留
        contentLines.push(lines[j].trimStart());
      } else {
        contentLines.push(dedentLine(lines[j], contentIndent));
      }
      j += 1;
    }

    while (contentLines.length > 1 && isBlank(contentLines[contentLines.length - 1])) {
      contentLines.pop();
    }
    items.push(contentLines);
    i = j;
  }

  const tag = ordered ? "ol" : "ul";
  const itemsHtml = items
    .map((contentLines) => `<li>${contentLines.length === 1 ? renderInline(contentLines[0], true, options) : renderBlocks(contentLines, options)}</li>`)
    .join("");
  return { html: `<${tag}>${itemsHtml}</${tag}>`, next: i };
}

function startsBlock(lines, index) {
  const line = lines[index];
  if (isBlank(line)) return true;
  if (isFenceStart(line)) return true;
  if (isHeading(line)) return true;
  if (isHorizontalRule(line)) return true;
  if (isBlockQuote(line)) return true;
  if (matchListItem(line)) return true;
  if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) return true;
  return false;
}

function renderBlocks(lines, options = {}) {
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (isBlank(line)) {
      i += 1;
      continue;
    }

    const fence = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*([A-Za-z0-9_+.#-]*)[ \t]*$/);
    if (fence) {
      const char = fence[1][0];
      const minLength = fence[1].length;
      const language = (fence[2] || "").replace(/[^\w-]/g, "");
      const codeLines = [];
      i += 1;
      while (i < lines.length && !isFenceEnd(lines[i], char, minLength)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const className = language ? ` class="language-${escapeHtml(language)}"` : "";
      out.push(`<pre><code${className}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2], true, options)}</h${level}>`);
      i += 1;
      continue;
    }

    if (isHorizontalRule(line)) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    if (isBlockQuote(line)) {
      const quoted = [];
      while (i < lines.length && isBlockQuote(lines[i])) {
        quoted.push(lines[i].replace(/^ {0,3}>[ \t]?/, ""));
        i += 1;
      }
      out.push(`<blockquote>${renderBlocks(quoted, options)}</blockquote>`);
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const table = renderTable(lines, i, options);
      out.push(table.html);
      i = table.next;
      continue;
    }

    if (matchListItem(line)) {
      const list = renderList(lines, i, options);
      out.push(list.html);
      i = list.next;
      continue;
    }

    const paragraph = [line.trim()];
    i += 1;
    while (i < lines.length && !startsBlock(lines, i)) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    out.push(`<p>${renderInline(paragraph.join("\n"), true, options)}</p>`);
  }

  return out.join("\n");
}

export function renderMarkdown(markdown, options = {}) {
  const normalized = String(markdown ?? "").replace(/\r\n?/g, "\n");
  return renderBlocks(normalized.split("\n"), options);
}

export function markdownToPlainText(markdown) {
  let text = String(markdown ?? "").replace(/\r\n?/g, "\n");
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, "$1");
  text = text.replace(/`([^`]+)`/g, "$1");
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/^ {0,3}#{1,6}[ \t]+/gm, "");
  text = text.replace(/^\s*>[ \t]?/gm, "");
  text = text.replace(/^\s*(?:[-+*]|\d+[.)])[ \t]+/gm, "");
  text = text.replace(/^\s*(?:[-*_]\s*){3,}$/gm, " ");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");
  text = text.replace(/[*_`]/g, "");
  text = text.replace(/<[^>]+>/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}
