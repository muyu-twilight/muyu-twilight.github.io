import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const CONTENT_DIR = path.join(ROOT, "content");
export const POSTS_DIR = path.join(CONTENT_DIR, "posts");
export const DRAFTS_DIR = path.join(CONTENT_DIR, "drafts");
export const UPLOADS_DIR = path.join(CONTENT_DIR, "uploads");
export const ASSETS_DIR = path.join(ROOT, "assets");
export const DOCS_DIR = path.join(ROOT, "docs");
export const ADMIN_DIR = path.join(ROOT, "tools", "admin");
export const SITE_FILE = path.join(CONTENT_DIR, "site.json");
export const ABOUT_FILE = path.join(CONTENT_DIR, "about.md");
export const FRIENDS_FILE = path.join(CONTENT_DIR, "friends.json");
export const GALLERY_FILE = path.join(CONTENT_DIR, "gallery.json");
export const GALLERY_STAGING_FILE = path.join(CONTENT_DIR, "gallery-staging.json");

export function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

export function relativePosix(from, to) {
  return toPosix(path.relative(from, to));
}
