function parseScalar(raw) {
  const value = raw.trim();
  if (value === "") return "";

  if (value.startsWith("[") && value.endsWith("]")) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item));
    } catch {
      // 兼容手写的 [a, b] 这类非严格 JSON 写法
    }
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(",")
      .map((item) => item.trim().replace(/^["']|["']$/g, "").trim())
      .filter(Boolean);
  }

  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }

  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }

  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null") return null;
  return value;
}

export function parseFrontMatter(text) {
  const normalized = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines[0]?.trim() !== "---") {
    return { data: {}, body: normalized };
  }

  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) {
    return { data: {}, body: normalized };
  }

  const data = {};
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    if (!key) continue;
    data[key] = parseScalar(line.slice(colon + 1));
  }

  return {
    data,
    body: lines.slice(end + 1).join("\n").replace(/^\n+/, "")
  };
}

export function serializePost(post) {
  const data = {
    title: post.title || "",
    date: post.date || "",
    category: post.category || "",
    tags: Array.isArray(post.tags) ? post.tags : [],
    summary: post.summary || "",
    cover: post.cover || "",
    pinned: Boolean(post.pinned)
  };

  const lines = ["---"];
  for (const [key, value] of Object.entries(data)) {
    lines.push(`${key}: ${JSON.stringify(value)}`);
  }
  lines.push("---", "");
  const body = String(post.content ?? "").replace(/\r\n?/g, "\n").trim();
  if (body) lines.push(body);
  return `${lines.join("\n")}\n`;
}
