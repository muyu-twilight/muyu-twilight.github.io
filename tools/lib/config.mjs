import { readFile, writeFile } from "node:fs/promises";
import { ABOUT_FILE, FRIENDS_FILE, GALLERY_FILE, SITE_FILE } from "./paths.mjs";

const DEFAULT_SITE = {
  title: "我的博客",
  author: "",
  subtitle: "",
  description: "",
  url: "",
  github: "",
  avatar: ""
};

export async function loadSiteConfig() {
  let raw;
  try {
    raw = await readFile(SITE_FILE, "utf8");
  } catch {
    return { ...DEFAULT_SITE };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`content/site.json 不是合法的 JSON：${error.message}`);
  }

  const site = { ...DEFAULT_SITE };
  for (const key of Object.keys(DEFAULT_SITE)) {
    if (typeof parsed[key] === "string") {
      site[key] = parsed[key].trim();
    }
  }
  if (!site.title) site.title = DEFAULT_SITE.title;
  return site;
}

export function absoluteUrl(site, pathname) {
  const base = (site.url || "").replace(/\/+$/, "");
  if (!base) return "";
  return `${base}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

export async function readAbout() {
  try {
    return (await readFile(ABOUT_FILE, "utf8")).replace(/\r\n?/g, "\n").trim();
  } catch {
    return "";
  }
}

export async function writeAbout(content) {
  const normalized = String(content ?? "").replace(/\r\n?/g, "\n").trim();
  await writeFile(ABOUT_FILE, normalized ? `${normalized}\n` : "", "utf8");
  return normalized;
}

export async function loadFriendsConfig() {
  let raw;
  try {
    raw = await readFile(FRIENDS_FILE, "utf8");
  } catch {
    return { repository: "", friends: [] };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`content/friends.json 不是合法的 JSON：${error.message}`);
  }

  const repository = typeof parsed.repository === "string" ? parsed.repository.trim() : "";
  const friends = Array.isArray(parsed.friends)
    ? parsed.friends
        .filter((friend) => friend && typeof friend === "object")
        .map((friend) => ({
          name: String(friend.name ?? "").trim(),
          url: String(friend.url ?? "").trim(),
          avatar: String(friend.avatar ?? "").trim(),
          description: String(friend.description ?? "").trim()
        }))
        .filter((friend) => friend.name && friend.url)
    : [];

  return { repository, friends };
}

function normalizeGalleryCategoryName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeGalleryDate(value) {
  const date = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

function normalizeGalleryTags(value) {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,，]/)
      : [];
  const seen = new Set();
  const tags = [];
  for (const item of items) {
    const tag = String(item ?? "").trim().replace(/\s+/g, " ");
    if (!tag || tag.length > 40) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 30) break;
  }
  return tags;
}

export function sortGalleryPhotos(photos) {
  return (Array.isArray(photos) ? photos : [])
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      const dateA = String(a.photo?.date ?? "");
      const dateB = String(b.photo?.date ?? "");
      if (dateA !== dateB) {
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.localeCompare(dateA);
      }
      return a.index - b.index;
    })
    .map((entry) => entry.photo);
}

export async function loadGalleryConfig() {
  let raw;
  try {
    raw = await readFile(GALLERY_FILE, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return { categories: [], photos: [] };
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`content/gallery.json 不是合法的 JSON：${error.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("content/gallery.json 顶层必须是对象");
  }

  const categories = [];
  const categoryKeys = new Set();
  const addCategory = (rawName) => {
    const name = normalizeGalleryCategoryName(rawName);
    if (!name) return "";
    const key = name.toLowerCase();
    if (categoryKeys.has(key)) return categories.find((item) => item.toLowerCase() === key) || name;
    categoryKeys.add(key);
    categories.push(name);
    return name;
  };

  if (Array.isArray(parsed.categories)) {
    for (const item of parsed.categories) {
      if (typeof item === "string") addCategory(item);
      else if (item && typeof item === "object") addCategory(item.name);
    }
  }

  const photos = [];
  if (Array.isArray(parsed.photos)) {
    for (const item of parsed.photos) {
      if (!item || typeof item !== "object") continue;
      const url = String(item.url ?? "").trim();
      const categoryName = addCategory(item.category);
      if (!url || !categoryName) continue;
      photos.push({
        url,
        thumb: String(item.thumb ?? "").trim(),
        description: String(item.description ?? "").trim(),
        tags: normalizeGalleryTags(item.tags),
        category: categoryName,
        date: normalizeGalleryDate(item.date)
      });
    }
  }

  return { categories, photos: sortGalleryPhotos(photos) };
}
