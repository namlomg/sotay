import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, watch } from "node:fs";
import { basename, extname, join } from "node:path";
import * as store from "./db.ts";
import { plainTextToHtml } from "./shared/html.ts";

const TEXT_EXTENSIONS = new Set([".md", ".markdown", ".txt"]);
const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
};
const AUDIO_MIME: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".webm": "audio/webm",
};

function inboxDir(): string {
  return Bun.env["INBOX_DIR"] ?? "data/inbox";
}

function safeName(name: string): string {
  return name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-120);
}

function parseInboxTags(text: string): string[] {
  const tags = new Set<string>();
  for (const match of text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,24})/gu)) {
    if (match[1]) tags.add(match[1]);
    if (tags.size >= 8) break;
  }
  return [...tags];
}

function textTitle(text: string, fallback: string): string {
  const first = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  const cleaned = (first ?? "").replace(/^#{1,6}\s+/, "").trim();
  return (cleaned || fallback).slice(0, 120);
}

function moveProcessed(path: string, processed: string): void {
  const target = join(processed, `${Date.now()}-${basename(path)}`);
  try {
    renameSync(path, target);
  } catch {
    try {
      copyFileSync(path, target);
      unlinkSync(path);
    } catch {
      // Giữ file lại để lần quét sau thử tiếp.
    }
  }
}

function importText(path: string): boolean {
  const text = readFileSync(path, "utf8").replace(/\u0000/g, "");
  if (!text.trim()) return false;
  const fallback = basename(path, extname(path));
  store.createNote({
    title: textTitle(text, fallback),
    body: plainTextToHtml(text),
    tags: parseInboxTags(text),
  });
  return true;
}

function importFile(path: string): boolean {
  const extension = extname(path).toLowerCase();
  const mime = IMAGE_MIME[extension] ?? AUDIO_MIME[extension];
  if (!mime) return false;

  const size = statSync(path).size;
  if (size <= 0 || size > 100 * 1024 * 1024) return false;

  const name = basename(path);
  const note = store.createNote({
    title: name.slice(0, 120),
    body: plainTextToHtml(`Tệp từ hộp thư: ${name}`),
    tags: ["inbox"],
  });
  const storedName = `${Date.now()}-${safeName(name)}`;
  const folder = `${store.ATTACHMENTS_DIR}/${note.id}`;
  mkdirSync(folder, { recursive: true });
  copyFileSync(path, `${folder}/${storedName}`);
  const attachment = store.addAttachment({ noteId: note.id, name, mime, size, storedName });
  if (!attachment) {
    const folderPath = `${store.ATTACHMENTS_DIR}/${note.id}/${storedName}`;
    if (existsSync(folderPath)) unlinkSync(folderPath);
    return false;
  }
  return true;
}

let scanning = false;

export function scanInboxOnce(): number {
  if (scanning) return 0;
  scanning = true;
  let imported = 0;
  try {
    const root = inboxDir();
    const processed = join(root, "processed");
    mkdirSync(processed, { recursive: true });
    for (const name of readdirSync(root)) {
      if (name.startsWith(".") || name === "processed") continue;
      const path = join(root, name);
      try {
        if (!statSync(path).isFile()) continue;
        const extension = extname(name).toLowerCase();
        const ok = TEXT_EXTENSIONS.has(extension) ? importText(path) : importFile(path);
        if (ok) {
          moveProcessed(path, processed);
          imported += 1;
          console.log(`Inbox: đã nhập ${name}`);
        }
      } catch (error) {
        console.error(`Inbox: lỗi ${name}`, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    scanning = false;
  }
  return imported;
}

let started = false;

export function startInboxWatcher(): void {
  if (started) return;
  started = true;
  const root = inboxDir();
  mkdirSync(join(root, "processed"), { recursive: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => scanInboxOnce(), 500);
  };

  try {
    watch(root, schedule);
  } catch {
    // Một số hệ thống không hỗ trợ watch; vẫn quét định kỳ.
  }
  scanInboxOnce();
  setInterval(scanInboxOnce, 10_000);
}
