import { readFile, writeFile } from "node:fs/promises";
import { ABOUT_FILE, SITE_FILE } from "./paths.mjs";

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
