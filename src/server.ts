import { buildClient } from "./build-client.ts";
import { startInboxWatcher } from "./inbox.ts";
import { emitNoteDeleted, emitNoteSaved, loadPlugins, pluginInfo } from "./plugins.ts";
import { mkdirSync, unlinkSync } from "node:fs";
import * as store from "./db.ts";
import { htmlToMarkdown, plainTextToHtml } from "./shared/html.ts";
import { page } from "./views/layout.ts";
import { isDueFilter, isFilter, isSort } from "./shared/types.ts";
import type { DueFilter, Filter, Note, NoteInput } from "./shared/types.ts";
import { vaultReady } from "./vault.ts";

const BASE_PORT = Number(Bun.env.PORT ?? 3123);
const SCHEMA_VERSION = 4;
const EXPORT_APP = "retro-notes";
const MAX_IMPORT_BYTES = 20_000_000;
const MAX_BODY_BYTES = 120_000;
const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function html(markup: string): Response {
  return new Response(markup, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function serveFile(path: string, type: string): Promise<Response> {
  const file = Bun.file(path);
  if (!(await file.exists())) return new Response("Không tìm thấy tệp", { status: 404 });
  return new Response(await file.arrayBuffer(), {
    headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" },
  });
}

async function readJson(req: Request, limit = 250_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > limit) throw new HttpError(413, "Dữ liệu quá lớn");
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "Dữ liệu phải là một object JSON");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "JSON không hợp lệ");
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sanitizeInput(raw: Record<string, unknown>): NoteInput {
  const input: NoteInput = {};
  if (typeof raw["title"] === "string") input.title = raw["title"].slice(0, 120);
  if (typeof raw["body"] === "string") input.body = raw["body"].slice(0, MAX_BODY_BYTES);
  if (typeof raw["done"] === "boolean") input.done = raw["done"];
  if (typeof raw["pinned"] === "boolean") input.pinned = raw["pinned"];
  if (typeof raw["vault"] === "boolean") {
    if (raw["vault"] && !vaultReady()) throw new HttpError(400, "Chưa đặt SOTAY_VAULT_KEY nên không bật được khoá");
    input.vault = raw["vault"];
  }
  if (Array.isArray(raw["tags"])) {
    input.tags = raw["tags"].filter((tag): tag is string => typeof tag === "string").slice(0, 8);
  }
  if (raw["dueAt"] === null) {
    input.dueAt = null;
  } else if (raw["dueAt"] !== undefined) {
    const dueAt = parseStamp(raw["dueAt"]);
    if (!dueAt) throw new HttpError(400, "Hạn chót không hợp lệ");
    input.dueAt = dueAt;
  }
  return input;
}

function parseId(raw: string | undefined): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Mã ghi chú không hợp lệ");
  return id;
}

function fileStamp(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

function attachment(body: string, type: string, filename: string): Response {
  return new Response(body, {
    headers: {
      "content-type": `${type}; charset=utf-8`,
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}

function exportJson(): Response {
  const notes = store.listAllNotes().map(({ snippet: _snippet, bodyText: _bodyText, ...note }) => note);
  const payload = {
    app: EXPORT_APP,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    notes,
  };
  return attachment(JSON.stringify(payload, null, 2), "application/json", `ghi-chu-${fileStamp()}.json`);
}

function exportMarkdown(): Response {
  const notes = store.listAllNotes();
  const alive = notes.filter((note) => !note.deletedAt);
  const trashed = notes.filter((note) => note.deletedAt);
  const lines: string[] = [
    "# Ghi chú Retro",
    "",
    `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`,
    `Tổng: ${notes.length} ghi chú (${trashed.length} trong thùng rác)`,
    "",
    "---",
    "",
  ];

  const writeNote = (note: Note) => {
    const title = note.title.replace(/\s+/g, " ").trim() || "Chưa đặt tên";
    const meta = [`Tạo: ${note.createdAt}`, `Cập nhật: ${note.updatedAt}`];
    if (note.tags.length > 0) meta.push(`Thẻ: ${note.tags.map((tag) => `#${tag}`).join(" ")}`);
    if (note.done) meta.push("Trạng thái: xong");
    if (note.pinned) meta.push("Ghim");
    if (note.dueAt) meta.push(`Hạn: ${note.dueAt}`);
    if (note.archivedAt) meta.push(`Lưu trữ: ${note.archivedAt}`);
    if (note.deletedAt) meta.push(`Đã xoá: ${note.deletedAt}`);
    if (note.attachments.length > 0) meta.push(`Tệp: ${note.attachments.map((file) => file.name).join(", ")}`);
    lines.push(`## ${title}`, "", `> ${meta.join(" · ")}`, "");
    const body = htmlToMarkdown(note.body);
    if (body) lines.push(body, "");
    lines.push("---", "");
  };

  for (const note of alive) writeNote(note);
  if (trashed.length > 0) {
    lines.push("# Thùng rác", "");
    for (const note of trashed) writeNote(note);
  }

  return attachment(lines.join("\n"), "text/markdown", `ghi-chu-${fileStamp()}.md`);
}

function parseStamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

async function importResponse(req: Request): Promise<Response> {
  const payload = await readJson(req, MAX_IMPORT_BYTES);
  const version = payload["schemaVersion"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > SCHEMA_VERSION) {
    throw new HttpError(400, "Phiên bản dữ liệu không được hỗ trợ");
  }

  const rawNotes = payload["notes"];
  if (!Array.isArray(rawNotes)) throw new HttpError(400, "Thiếu danh sách ghi chú");
  if (rawNotes.length > 10_000) throw new HttpError(413, "Quá nhiều ghi chú trong một lần nhập");

  let added = 0;
  let skipped = 0;
  let failed = 0;
  const errors: string[] = [];
  const fingerprints = new Set<string>();
  const now = new Date().toISOString();

  const fail = (index: number, reason: string) => {
    failed += 1;
    if (errors.length < 5) errors.push(`Mục ${index + 1}: ${reason}`);
  };

  for (let index = 0; index < rawNotes.length; index += 1) {
    const raw = rawNotes[index];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      fail(index, "không phải object");
      continue;
    }

    const item = raw as Record<string, unknown>;
    const createdAt = item["createdAt"] === undefined || item["createdAt"] === null ? now : parseStamp(item["createdAt"]);
    if (!createdAt) {
      fail(index, "createdAt không hợp lệ");
      continue;
    }

    const updatedAt =
      item["updatedAt"] === undefined || item["updatedAt"] === null ? createdAt : parseStamp(item["updatedAt"]);
    if (!updatedAt) {
      fail(index, "updatedAt không hợp lệ");
      continue;
    }

    let deletedAt: string | null = null;
    if (item["deletedAt"] !== undefined && item["deletedAt"] !== null) {
      deletedAt = parseStamp(item["deletedAt"]);
      if (!deletedAt) {
        fail(index, "deletedAt không hợp lệ");
        continue;
      }
    }

    let archivedAt: string | null = null;
    if (item["archivedAt"] !== undefined && item["archivedAt"] !== null) {
      archivedAt = parseStamp(item["archivedAt"]);
      if (!archivedAt) {
        fail(index, "archivedAt không hợp lệ");
        continue;
      }
    }

    let id: number | undefined;
    if (item["id"] !== undefined && item["id"] !== null) {
      const rawId = item["id"];
      if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0) {
        fail(index, "id không hợp lệ");
        continue;
      }
      id = rawId;
    }

    let dueAt: string | null = null;
    if (item["dueAt"] !== undefined && item["dueAt"] !== null) {
      dueAt = parseStamp(item["dueAt"]);
      if (!dueAt) {
        fail(index, "dueAt không hợp lệ");
        continue;
      }
    }

    if (id !== undefined && store.getNote(id)) {
      skipped += 1;
      continue;
    }

    const input = sanitizeInput(item);
    if (version <= 2 && typeof item["body"] === "string") input.body = plainTextToHtml(item["body"]);
    const title = input.title ?? "";
    const fingerprint = `${title}\u0000${createdAt}`;
    if (fingerprints.has(fingerprint) || store.findNoteFingerprint(title, createdAt) !== null) {
      skipped += 1;
      continue;
    }

    try {
      const note = store.importNote({ ...input, createdAt, updatedAt, deletedAt, archivedAt, dueAt, id });
      if (!note) {
        skipped += 1;
        continue;
      }
      fingerprints.add(fingerprint);
      added += 1;
    } catch {
      fail(index, "không ghi được vào cơ sở dữ liệu");
    }
  }

  return json({ added, skipped, failed, errors });
}

const INLINE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "text/plain",
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  ogg: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  pdf: "application/pdf",
  txt: "text/plain",
};

function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "tep";
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) || "tep";
}

function extensionOf(name: string): string {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(name);
  return match ? `.${match[1]!.toLowerCase()}` : "";
}

function mimeFor(file: File, name: string): string {
  const declared = file.type.split(";")[0]!.trim().toLowerCase();
  if (declared) return declared;
  const extension = extensionOf(name).slice(1);
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

function contentDisposition(kind: "inline" | "attachment", name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

async function uploadAttachment(req: Request, noteId: number): Promise<Response> {
  const note = store.getNote(noteId);
  if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
  if (note.deletedAt) throw new HttpError(400, "Không thể thêm tệp vào ghi chú trong thùng rác");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "Dữ liệu tệp không hợp lệ");
  }

  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Thiếu tệp cần tải lên");
  if (file.size <= 0) throw new HttpError(400, "Tệp rỗng");
  if (file.size > MAX_ATTACHMENT_BYTES) throw new HttpError(413, "Tệp vượt quá 100 MB");

  const name = cleanFileName(file.name || "tep");
  const storedName = `${crypto.randomUUID()}${extensionOf(name)}`;
  const directory = `${store.ATTACHMENTS_DIR}/${noteId}`;
  mkdirSync(directory, { recursive: true });
  const target = `${directory}/${storedName}`;

  try {
    await Bun.write(target, file);
    const attachment = store.addAttachment({
      noteId,
      name,
      mime: mimeFor(file, name),
      size: file.size,
      storedName,
    });
    if (!attachment) throw new HttpError(404, "Không tìm thấy ghi chú");
    return json({ attachment }, 201);
  } catch (error) {
    try {
      unlinkSync(target);
    } catch {
      // Tệp chưa được ghi hoặc đã bị dọn.
    }
    if (error instanceof HttpError) throw error;
    throw new HttpError(500, "Không lưu được tệp");
  }
}

async function serveAttachment(url: URL, id: number, rangeHeader: string | null): Promise<Response> {
  const attachment = store.getStoredAttachment(id);
  if (!attachment) throw new HttpError(404, "Không tìm thấy tệp");

  const path = `${store.ATTACHMENTS_DIR}/${attachment.noteId}/${attachment.storedName}`;
  const file = Bun.file(path);
  if (!(await file.exists())) throw new HttpError(404, "Tệp không còn trên ổ đĩa");

  const inline = !url.searchParams.has("download") && INLINE_MIME.has(attachment.mime);
  const headers = {
    "content-type": inline ? attachment.mime : "application/octet-stream",
    "content-disposition": contentDisposition(inline ? "inline" : "attachment", attachment.name),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  };

  const range = rangeHeader ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim()) : null;
  if (range && file.size > 0) {
    const total = file.size;
    let start = range[1] ? Number(range[1]) : 0;
    let end = range[2] ? Number(range[2]) : total - 1;
    if (!range[1] && range[2]) {
      const suffix = Number(range[2]);
      start = Math.max(0, total - suffix);
      end = total - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= total || start > end) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
    }
    end = Math.min(end, total - 1);
    const data = await file.arrayBuffer();
    return new Response(data.slice(start, end + 1), {
      status: 206,
      headers: {
        ...headers,
        "content-range": `bytes ${start}-${end}/${total}`,
        "content-length": String(end - start + 1),
      },
    });
  }

  return new Response(await file.arrayBuffer(), {
    headers: { ...headers, "content-length": String(file.size) },
  });
}

function tagsWithActive(tag: string | null): ReturnType<typeof store.listTags> {
  const tags = store.listTags();
  if (!tag || tags.some((item) => item.name === tag)) return tags;
  return [{ name: tag, count: 0 }, ...tags];
}

function parseSearch(raw: string, defaultFilter: Filter) {
  const tokens = raw.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  const words: string[] = [];
  let filter: Filter = defaultFilter;
  let tag: string | null = null;
  let due: DueFilter | null = null;
  let pinned = false;

  const clean = (value: string) => value.replace(/^"|"$/g, "").trim();

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower.startsWith("tag:")) {
      const value = clean(token.slice(4));
      if (value) tag = value;
      continue;
    }
    if (lower.startsWith("is:")) {
      const value = lower.slice(3);
      if (isFilter(value)) filter = value;
      else if (value === "pinned") pinned = true;
      continue;
    }
    if (lower.startsWith("due:")) {
      const value = lower.slice(4);
      if (isDueFilter(value)) due = value;
      continue;
    }
    words.push(clean(token));
  }

  return { q: words.join(" "), filter, tag, due, pinned };
}

async function runLocal(command: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const proc = Bun.spawn({ cmd: command, stdout: "pipe", stderr: "pipe" });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { code, stdout, stderr };
  } catch (error) {
    return {
      code: 127,
      stdout: "",
      stderr: error instanceof Error ? error.message : "Không chạy được lệnh",
    };
  }
}

async function ocrResponse(id: number): Promise<Response> {
  const attachment = store.getStoredAttachment(id);
  if (!attachment) throw new HttpError(404, "Không tìm thấy tệp");
  if (!attachment.mime.startsWith("image/") || attachment.mime === "image/svg+xml") {
    throw new HttpError(400, "Chỉ OCR được ảnh");
  }
  const path = `${store.ATTACHMENTS_DIR}/${attachment.noteId}/${attachment.storedName}`;
  let result = await runLocal(["tesseract", path, "stdout", "-l", "vie+eng"]);
  if (result.code !== 0) result = await runLocal(["tesseract", path, "stdout", "-l", "eng"]);
  if (result.code === 127) throw new HttpError(501, "Chưa cài Tesseract. Cài tesseract để OCR offline.");
  if (result.code !== 0) throw new HttpError(500, "OCR thất bại");
  return json({ text: result.stdout.trim().slice(0, 20_000) });
}

async function transcribeResponse(id: number): Promise<Response> {
  const attachment = store.getStoredAttachment(id);
  if (!attachment) throw new HttpError(404, "Không tìm thấy tệp");
  if (!attachment.mime.startsWith("audio/")) throw new HttpError(400, "Chỉ chép lời được tệp âm thanh");
  const path = `${store.ATTACHMENTS_DIR}/${attachment.noteId}/${attachment.storedName}`;
  const work = `data/tmp/${crypto.randomUUID()}`;
  mkdirSync(work, { recursive: true });
  const result = await runLocal([
    "whisper",
    path,
    "--model",
    "base",
    "--output_format",
    "txt",
    "--output_dir",
    work,
    "--fp16",
    "False",
  ]);
  if (result.code === 127) throw new HttpError(501, "Chưa cài Whisper. Cài openai-whisper để chép lời offline.");
  if (result.code !== 0) throw new HttpError(500, "Chép lời thất bại");

  const stem = attachment.name.replace(/\.[^.]+$/, "");
  const output = Bun.file(`${work}/${stem}.txt`);
  const text = (await output.exists()) ? (await output.text()).trim() : "";
  return json({ text: text.slice(0, 20_000) });
}

async function shareResponse(req: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "Dữ liệu chia sẻ không hợp lệ");
  }

  const text = String(form.get("text") ?? "").trim().slice(0, 20_000);
  const url = String(form.get("url") ?? "").trim().slice(0, 2_000);
  const rawTitle = String(form.get("title") ?? "").trim().slice(0, 120);
  const files = [...form.getAll("files"), ...form.getAll("file")].filter((item): item is File => item instanceof File);
  const title = rawTitle || text.split(/\r?\n/)[0]?.slice(0, 120) || files[0]?.name.slice(0, 120) || "Chia sẻ";
  const body = [text, url].filter(Boolean).map((line) => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`).join("");
  const note = store.createNote({ title, body, tags: ["chia sẻ"] });
  await emitNoteSaved(note);

  for (const file of files.slice(0, 10)) {
    if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) continue;
    const name = cleanFileName(file.name || "tep");
    const storedName = `${crypto.randomUUID()}${extensionOf(name)}`;
    const directory = `${store.ATTACHMENTS_DIR}/${note.id}`;
    mkdirSync(directory, { recursive: true });
    const target = `${directory}/${storedName}`;
    try {
      await Bun.write(target, file);
      store.addAttachment({ noteId: note.id, name, mime: mimeFor(file, name), size: file.size, storedName });
    } catch {
      try {
        unlinkSync(target);
      } catch {
        // Bỏ qua tệp lỗi, vẫn giữ ghi chú.
      }
    }
  }

  return new Response(null, { status: 303, headers: { location: "/" } });
}

function listResponse(url: URL): Response {
  const filterParam = url.searchParams.get("filter");
  const filter = isFilter(filterParam) ? filterParam : "all";
  const sortParam = url.searchParams.get("sort");
  const sort = isSort(sortParam) ? sortParam : "pinned";
  const rawQuery = (url.searchParams.get("q") ?? "").slice(0, 200);
  const search = parseSearch(rawQuery, filter);
  const tag = search.tag ?? (url.searchParams.get("tag") || null);

  return json({
    notes: store.listNotes({ q: search.q, filter: search.filter, tag, sort, pinned: search.pinned, due: search.due }),
    tags: tagsWithActive(tag),
    stats: store.stats(),
    filter: search.filter,
    q: search.q,
    tag,
    sort,
  });
}

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (method === "GET" && path === "/") {
    const filterParam = url.searchParams.get("filter");
    const filter = isFilter(filterParam) ? filterParam : "all";
    const sortParam = url.searchParams.get("sort");
    const sort = isSort(sortParam) ? sortParam : "pinned";
    const q = (url.searchParams.get("q") ?? "").slice(0, 200);
    const search = parseSearch(q, filter);
    const tag = search.tag ?? (url.searchParams.get("tag") || null);
    return html(
      page({
        notes: store.listNotes({ filter: search.filter, q: search.q, tag, sort, pinned: search.pinned, due: search.due }),
        tags: tagsWithActive(tag),
        stats: store.stats(),
        filter: search.filter,
        q: search.q,
        tag,
        sort,
      }),
    );
  }

  if (method === "GET" && path === "/styles.css") return serveFile("public/styles.css", "text/css");
  if (method === "GET" && path === "/app.js") return serveFile("public/app.js", "text/javascript");
  if (method === "GET" && path === "/manifest.webmanifest") return serveFile("public/manifest.webmanifest", "application/manifest+json");
  if (method === "GET" && path === "/icon.svg") return serveFile("public/icon.svg", "image/svg+xml");
  if (method === "GET" && path === "/sw.js") return serveFile("public/sw.js", "text/javascript");
  if (method === "POST" && path === "/share") return shareResponse(req);

  if (method === "GET" && path === "/api/export") {
    const format = (url.searchParams.get("format") ?? "json").toLowerCase();
    if (format === "json") return exportJson();
    if (format === "markdown" || format === "md") return exportMarkdown();
    throw new HttpError(400, "Định dạng xuất không hợp lệ");
  }

  if (method === "POST" && path === "/api/import") return importResponse(req);

  if (method === "GET" && path === "/api/plugins") return json(pluginInfo());

  if (method === "GET" && path === "/api/vault") return json({ ready: vaultReady() });

  const attachListMatch = /^\/api\/notes\/(\d+)\/attachments$/.exec(path);
  if (attachListMatch && method === "POST") {
    return uploadAttachment(req, parseId(attachListMatch[1]));
  }

  const mediaMatch = /^\/api\/attachments\/(\d+)\/(ocr|transcribe)$/.exec(path);
  if (mediaMatch && method === "POST") {
    const id = parseId(mediaMatch[1]);
    return mediaMatch[2] === "ocr" ? ocrResponse(id) : transcribeResponse(id);
  }

  const attachmentMatch = /^\/api\/attachments\/(\d+)$/.exec(path);
  if (attachmentMatch) {
    const attachmentId = parseId(attachmentMatch[1]);
    if (method === "GET") return serveAttachment(url, attachmentId, req.headers.get("range"));
    if (method === "DELETE") {
      if (!store.deleteAttachment(attachmentId)) throw new HttpError(404, "Không tìm thấy tệp");
      return json({ ok: true });
    }
    throw new HttpError(405, "Phương thức không hợp lệ");
  }

  if (method === "GET" && path === "/api/reminders") {
    return json({ notes: store.dueNotes(), now: new Date().toISOString() });
  }

  if (path === "/api/notes" && method === "GET") return listResponse(url);

  if (path === "/api/notes" && method === "POST") {
    const input = sanitizeInput(await readJson(req));
    const note = store.createNote(input);
    await emitNoteSaved(note);
    return json({ note }, 201);
  }

  if (method === "POST" && path === "/api/daily") {
    const note = store.dailyNote();
    await emitNoteSaved(note);
    return json({ note });
  }

  if (method === "GET" && path === "/api/tasks") {
    return json({ tasks: store.listTasks() });
  }

  const taskMatch = /^\/api\/notes\/(\d+)\/tasks\/(\d+)$/.exec(path);
  if (taskMatch && method === "POST") {
    const input = await readJson(req);
    const note = store.toggleTask(parseId(taskMatch[1]), parseId(taskMatch[2]), input.done === true);
    if (!note) throw new HttpError(404, "Không tìm thấy việc");
    await emitNoteSaved(note);
    return json({ note });
  }

  if (method === "GET" && path === "/api/review") {
    return json({ notes: store.reviewNotes() });
  }

  const reviewMatch = /^\/api\/notes\/(\d+)\/review$/.exec(path);
  if (reviewMatch && method === "POST") {
    const note = store.touchNote(parseId(reviewMatch[1]));
    if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
    await emitNoteSaved(note);
    return json({ note });
  }

  const linksMatch = /^\/api\/notes\/(\d+)\/links$/.exec(path);
  if (linksMatch && method === "GET") {
    const id = parseId(linksMatch[1]);
    if (!store.getNote(id)) throw new HttpError(404, "Không tìm thấy ghi chú");
    return json(store.noteLinks(id));
  }

  const versionMatch = /^\/api\/notes\/(\d+)\/versions$/.exec(path);
  if (versionMatch && method === "GET") {
    const id = parseId(versionMatch[1]);
    if (!store.getNote(id)) throw new HttpError(404, "Không tìm thấy ghi chú");
    return json({ versions: store.listVersions(id) });
  }

  const restoreVersionMatch = /^\/api\/notes\/(\d+)\/versions\/(\d+)\/restore$/.exec(path);
  if (restoreVersionMatch && method === "POST") {
    const note = store.restoreVersion(parseId(restoreVersionMatch[1]), parseId(restoreVersionMatch[2]));
    if (!note) throw new HttpError(404, "Không tìm thấy phiên bản");
    await emitNoteSaved(note);
    return json({ note });
  }

  const actionMatch = /^\/api\/notes\/(\d+)\/(restore|purge|archive|unarchive)$/.exec(path);
  if (actionMatch) {
    const id = parseId(actionMatch[1]);

    if (actionMatch[2] === "restore" && method === "POST") {
      const note = store.restoreNote(id);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú trong thùng rác");
      await emitNoteSaved(note);
      return json({ note });
    }

    if (actionMatch[2] === "archive" && method === "POST") {
      const note = store.archiveNote(id);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
      return json({ note });
    }

    if (actionMatch[2] === "unarchive" && method === "POST") {
      const note = store.unarchiveNote(id);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú đã lưu trữ");
      return json({ note });
    }

    if (actionMatch[2] === "purge" && method === "DELETE") {
      if (!store.purgeNote(id)) throw new HttpError(404, "Không tìm thấy ghi chú trong thùng rác");
      await emitNoteDeleted(id);
      return json({ ok: true });
    }

    throw new HttpError(405, "Phương thức không hợp lệ");
  }

  const idMatch = /^\/api\/notes\/(\d+)$/.exec(path);
  if (idMatch) {
    const id = parseId(idMatch[1]);

    if (method === "GET") {
      const note = store.getNote(id);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
      return json({ note });
    }

    if (method === "PATCH") {
      const input = sanitizeInput(await readJson(req));
      const note = store.updateNote(id, input);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
      await emitNoteSaved(note);
      return json({ note });
    }

    if (method === "DELETE") {
      const note = store.trashNote(id);
      if (!note) throw new HttpError(404, "Không tìm thấy ghi chú");
      return json({ note });
    }
  }

  if (path === "/favicon.ico") return new Response(null, { status: 204 });

  throw new HttpError(404, "Không tìm thấy");
}

export async function start(initialPort = BASE_PORT) {
  await loadPlugins();
  startInboxWatcher();
  let port = initialPort;

  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const server = Bun.serve({
        port,
        hostname: "127.0.0.1",
        maxRequestBodySize: 110 * 1024 * 1024,
        idleTimeout: 255,
        fetch: handleRequest,
      });
      console.log(`GHI CHÚ sẵn sàng -> http://localhost:${server.port}`);
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/EADDRINUSE|address already in use/i.test(message) || attempt === 9) throw error;
      port += 1;
    }
  }
}

export async function handleRequest(req: Request): Promise<Response> {
  try {
    return await route(req);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Lỗi máy chủ" }, 500);
  }
}

if (import.meta.main) {
  await buildClient();
  const purged = store.purgeExpired();
  if (purged > 0) console.log(`Đã dọn ${purged} ghi chú quá hạn trong thùng rác`);
  start();
}
