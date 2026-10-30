import { Database } from "bun:sqlite";
import { mkdirSync, rmSync, unlinkSync } from "node:fs";
import { htmlToText, plainTextToHtml, sanitizeHtml } from "./shared/html.ts";
import type { Attachment, Filter, ListOptions, Note, NoteInput, Stats, TagCount } from "./shared/types.ts";

export const DB_PATH = Bun.env["DB_PATH"] ?? "data/notes.db";

const DB_BASE = (DB_PATH.split(/[\\/]/).pop() ?? "notes.db").replace(/\.db$/i, "");
export const ATTACHMENTS_DIR = `${directoryOfPath(DB_PATH) ?? "."}/attachments/${DB_BASE}`;

function directoryOfPath(path: string): string | null {
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return index > 0 ? path.slice(0, index) : null;
}

export function foldVietnamese(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const directory = directoryOfPath(DB_PATH);
if (directory) mkdirSync(directory, { recursive: true });
mkdirSync(ATTACHMENTS_DIR, { recursive: true });

const db = new Database(DB_PATH, { create: true });

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    title_fold TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    body_fold TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT NULL,
    archived_at TEXT NULL,
    due_at TEXT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notes_order ON notes (pinned DESC, updated_at DESC);

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS note_tags (
    note_id INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, tag_id)
  );

  CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags (tag_id);

  CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_attachments_note ON attachments (note_id);

  CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5 (
    title,
    body_text,
    title_fold,
    body_fold,
    content = 'notes',
    content_rowid = 'id',
    tokenize = 'unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts (rowid, title, body_text, title_fold, body_fold)
    VALUES (new.id, new.title, new.body_text, new.title_fold, new.body_fold);
  END;

  CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts (notes_fts, rowid, title, body_text, title_fold, body_fold)
    VALUES ('delete', old.id, old.title, old.body_text, old.title_fold, old.body_fold);
  END;

  CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts (notes_fts, rowid, title, body_text, title_fold, body_fold)
    VALUES ('delete', old.id, old.title, old.body_text, old.title_fold, old.body_fold);
    INSERT INTO notes_fts (rowid, title, body_text, title_fold, body_fold)
    VALUES (new.id, new.title, new.body_text, new.title_fold, new.body_fold);
  END;
`);

type RawNote = {
  id: number;
  title: string;
  body: string;
  body_text: string;
  due_at: string | null;
  done: number;
  pinned: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  archived_at: string | null;
  tag_csv: string | null;
  snippet: string | null;
};

function userVersion(): number {
  const row = db.query<Record<string, number>>("PRAGMA user_version").get();
  return row?.user_version ?? 0;
}

if (userVersion() < 1) {
  db.exec("INSERT INTO notes_fts (notes_fts) VALUES ('rebuild'); PRAGMA user_version = 1;");
}

if (userVersion() < 2) {
  const columns = db.query<{ name: string }>("PRAGMA table_info(notes)").all().map((row) => row.name);
  if (!columns.includes("deleted_at")) {
    db.exec("ALTER TABLE notes ADD COLUMN deleted_at TEXT NULL;");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_notes_trash ON notes (deleted_at); PRAGMA user_version = 2;");
}

if (userVersion() < 3) {
  const columns = db.query<{ name: string }>("PRAGMA table_info(notes)").all().map((row) => row.name);
  const addedBodyText = !columns.includes("body_text");
  db.transaction(() => {
    if (addedBodyText) {
      db.exec("ALTER TABLE notes ADD COLUMN body_text TEXT NOT NULL DEFAULT '';");
      const rows = db.query<{ id: number; body: string }>("SELECT id, body FROM notes").all();
      const update = db.query("UPDATE notes SET body = ?, body_text = ? WHERE id = ?");
      for (const row of rows) {
        const body = plainTextToHtml(row.body);
        update.run(body, htmlToText(body), row.id);
      }
    }
    if (!columns.includes("due_at")) {
      db.exec("ALTER TABLE notes ADD COLUMN due_at TEXT NULL;");
    }
    db.exec(`
      DROP TRIGGER IF EXISTS notes_ai;
      DROP TRIGGER IF EXISTS notes_ad;
      DROP TRIGGER IF EXISTS notes_au;
      DROP TABLE IF EXISTS notes_fts;
      CREATE VIRTUAL TABLE notes_fts USING fts5 (
        title,
        body_text,
        content = 'notes',
        content_rowid = 'id',
        tokenize = 'unicode61 remove_diacritics 2'
      );
      CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts (rowid, title, body_text) VALUES (new.id, new.title, new.body_text);
      END;
      CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
        INSERT INTO notes_fts (notes_fts, rowid, title, body_text) VALUES ('delete', old.id, old.title, old.body_text);
      END;
      CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts (notes_fts, rowid, title, body_text) VALUES ('delete', old.id, old.title, old.body_text);
        INSERT INTO notes_fts (rowid, title, body_text) VALUES (new.id, new.title, new.body_text);
      END;
      INSERT INTO notes_fts (notes_fts) VALUES ('rebuild');
      CREATE INDEX IF NOT EXISTS idx_notes_due ON notes (due_at);
      PRAGMA user_version = 3;
    `);
  })();
}

if (userVersion() < 4) {
  const columns = db.query<{ name: string }>("PRAGMA table_info(notes)").all().map((row) => row.name);
  db.transaction(() => {
    if (!columns.includes("title_fold")) {
      db.exec("ALTER TABLE notes ADD COLUMN title_fold TEXT NOT NULL DEFAULT '';");
    }
    if (!columns.includes("body_fold")) {
      db.exec("ALTER TABLE notes ADD COLUMN body_fold TEXT NOT NULL DEFAULT '';");
    }

    const rows = db.query<{ id: number; title: string; body_text: string }>(
      "SELECT id, title, body_text FROM notes",
    ).all();
    const update = db.query("UPDATE notes SET title_fold = ?, body_fold = ? WHERE id = ?");
    for (const row of rows) {
      update.run(foldVietnamese(row.title), foldVietnamese(row.body_text), row.id);
    }

    db.exec(`
      DROP TRIGGER IF EXISTS notes_ai;
      DROP TRIGGER IF EXISTS notes_ad;
      DROP TRIGGER IF EXISTS notes_au;
      DROP TABLE IF EXISTS notes_fts;
      CREATE VIRTUAL TABLE notes_fts USING fts5 (
        title,
        body_text,
        title_fold,
        body_fold,
        content = 'notes',
        content_rowid = 'id',
        tokenize = 'unicode61 remove_diacritics 2'
      );
      CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts (rowid, title, body_text, title_fold, body_fold)
        VALUES (new.id, new.title, new.body_text, new.title_fold, new.body_fold);
      END;
      CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
        INSERT INTO notes_fts (notes_fts, rowid, title, body_text, title_fold, body_fold)
        VALUES ('delete', old.id, old.title, old.body_text, old.title_fold, old.body_fold);
      END;
      CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts (notes_fts, rowid, title, body_text, title_fold, body_fold)
        VALUES ('delete', old.id, old.title, old.body_text, old.title_fold, old.body_fold);
        INSERT INTO notes_fts (rowid, title, body_text, title_fold, body_fold)
        VALUES (new.id, new.title, new.body_text, new.title_fold, new.body_fold);
      END;
      INSERT INTO notes_fts (notes_fts) VALUES ('rebuild');
      PRAGMA user_version = 4;
    `);
  })();
}

if (userVersion() < 5) {
  const columns = db.query<{ name: string }>("PRAGMA table_info(notes)").all().map((row) => row.name);
  if (!columns.includes("archived_at")) {
    db.exec("ALTER TABLE notes ADD COLUMN archived_at TEXT NULL;");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_notes_archive ON notes (archived_at); PRAGMA user_version = 5;");
}

const TAG_CSV = `(SELECT group_concat(t.name, ',')
  FROM note_tags nt
  JOIN tags t ON t.id = nt.tag_id
  WHERE nt.note_id = n.id)`;

const BASE_COLUMNS = `n.id, n.title, n.body, n.body_text, n.due_at, n.done, n.pinned, n.created_at, n.updated_at, n.deleted_at, n.archived_at, ${TAG_CSV} AS tag_csv`;

function toNote(row: RawNote): Note {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    bodyText: row.body_text,
    tags: row.tag_csv ? row.tag_csv.split(",").filter(Boolean) : [],
    done: row.done === 1,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    archivedAt: row.archived_at ?? null,
    dueAt: row.due_at ?? null,
    attachments: [],
    snippet: row.snippet ?? null,
  };
}

type RawAttachment = {
  id: number;
  note_id: number;
  name: string;
  mime: string;
  size: number;
  created_at: string;
};

function toAttachment(row: RawAttachment): Attachment {
  return {
    id: row.id,
    noteId: row.note_id,
    name: row.name,
    mime: row.mime,
    size: row.size,
    createdAt: row.created_at,
  };
}

function mapNotes(rows: RawNote[]): Note[] {
  const notes = rows.map(toNote);
  if (notes.length === 0) return notes;

  const byId = new Map(notes.map((note) => [note.id, note]));
  const placeholders = notes.map(() => "?").join(",");
  const attachments = db
    .query<RawAttachment>(
      `SELECT id, note_id, name, mime, size, created_at
       FROM attachments
       WHERE note_id IN (${placeholders})
       ORDER BY id ASC`,
    )
    .all(...notes.map((note) => note.id));

  for (const row of attachments) {
    byId.get(row.note_id)?.attachments.push(toAttachment(row));
  }
  return notes;
}

function toFtsQuery(input: string): string | null {
  const tokens = foldVietnamese(input)
    .split(/\s+/)
    .map((token) => token.replace(/["']/g, "").replace(/[^\p{L}\p{N}_-]/gu, ""))
    .filter(Boolean)
    .slice(0, 12);

  if (tokens.length === 0) return null;
  return tokens
    .map(
      (token) =>
        `(title:"${token}"* OR body_text:"${token}"* OR title_fold:"${token}"* OR body_fold:"${token}"*)`,
    )
    .join(" AND ");
}

function normalizeTags(tags: string[]): string[] {
  const result: string[] = [];
  for (const raw of tags) {
    const name = raw
      .replace(/[\u0000-\u001f,]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 24);
    if (!name) continue;
    if (result.some((existing) => existing.toLowerCase() === name.toLowerCase())) continue;
    result.push(name);
    if (result.length >= 8) break;
  }
  return result;
}

export function listNotes(options: ListOptions = {}): Note[] {
  const filter: Filter = options.filter ?? "all";
  const query = (options.q ?? "").trim();
  const where: string[] = [];
  const params: (string | number)[] = [];
  let ftsJoin = "";
  let snippetColumn = "NULL AS snippet";

  if (filter === "trash") {
    where.push("n.deleted_at IS NOT NULL");
  } else {
    where.push("n.deleted_at IS NULL");
    if (filter === "archived") {
      where.push("n.archived_at IS NOT NULL");
    } else {
      where.push("n.archived_at IS NULL");
      if (filter === "active") where.push("n.done = 0");
      if (filter === "done") where.push("n.done = 1");
    }
  }

  if (options.tag) {
    where.push(
      `EXISTS (SELECT 1 FROM note_tags fnt JOIN tags ft ON ft.id = fnt.tag_id WHERE fnt.note_id = n.id AND ft.name = ?)`,
    );
    params.push(options.tag);
  }

  if (query) {
    const match = toFtsQuery(query);
    if (match) {
      where.push("notes_fts MATCH ?");
      params.push(match);
      ftsJoin = " JOIN notes_fts ON notes_fts.rowid = n.id";
      snippetColumn = "snippet(notes_fts, 1, char(1), char(2), '\u2026', 14) AS snippet";
    }
  }

  const sort = options.sort ?? "pinned";
  const order =
    filter === "trash"
      ? "n.deleted_at DESC, n.updated_at DESC"
      : sort === "updated"
        ? "n.updated_at DESC, n.id DESC"
        : sort === "created"
          ? "n.created_at DESC, n.id DESC"
          : sort === "title"
            ? "n.title COLLATE NOCASE ASC, n.id ASC"
            : "n.pinned DESC, n.updated_at DESC";

  const sql = `SELECT ${BASE_COLUMNS}, ${snippetColumn}
    FROM notes n${ftsJoin}
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY ${order}
    LIMIT 500`;

  return mapNotes(db.query<RawNote>(sql).all(...params));
}

export function getNote(id: number): Note | null {
  const row = db
    .query<RawNote>(`SELECT ${BASE_COLUMNS}, NULL AS snippet FROM notes n WHERE n.id = ?`)
    .get(id);
  return row ? mapNotes([row])[0]! : null;
}

export function listAllNotes(): Note[] {
  return mapNotes(
    db.query<RawNote>(`SELECT ${BASE_COLUMNS}, NULL AS snippet FROM notes n ORDER BY n.id ASC`).all(),
  );
}

export function findNoteFingerprint(title: string, createdAt: string): number | null {
  const row = db
    .query<{ id: number }>("SELECT id FROM notes WHERE title = ? AND created_at = ? LIMIT 1")
    .get(title, createdAt);
  return row?.id ?? null;
}

export type ImportedNoteInput = NoteInput & {
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  archivedAt?: string | null;
  id?: number;
};

function prepareBody(body: string | undefined): { body: string; bodyText: string } {
  const html = sanitizeHtml(body ?? "");
  return { body: html, bodyText: htmlToText(html) };
}

export function importNote(input: ImportedNoteInput): Note | null {
  const id = input.id;
  if (id !== undefined && !Number.isInteger(id)) return null;
  if (id !== undefined && db.query("SELECT 1 FROM notes WHERE id = ?").get(id)) return null;

  const prepared = prepareBody(input.body);
  const title = input.title ?? "";
  const values = [
    title,
    foldVietnamese(title),
    prepared.body,
    prepared.bodyText,
    foldVietnamese(prepared.bodyText),
    input.done ? 1 : 0,
    input.pinned ? 1 : 0,
    input.createdAt,
    input.updatedAt,
    input.deletedAt,
    input.archivedAt ?? null,
    input.dueAt ?? null,
  ] as const;

  const result =
    id !== undefined
      ? db
          .query(
            "INSERT INTO notes (id, title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, deleted_at, archived_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(id, ...values)
      : db
          .query(
            "INSERT INTO notes (title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, deleted_at, archived_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(...values);

  const noteId = Number(result.lastInsertRowid);
  if (input.tags && input.tags.length > 0) setTags(noteId, input.tags);
  return getNote(noteId);
}

export function createNote(input: NoteInput): Note {
  const now = new Date().toISOString();
  const prepared = prepareBody(input.body);
  const title = input.title ?? "";
  const result = db
    .query(
      "INSERT INTO notes (title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      title,
      foldVietnamese(title),
      prepared.body,
      prepared.bodyText,
      foldVietnamese(prepared.bodyText),
      input.done ? 1 : 0,
      input.pinned ? 1 : 0,
      now,
      now,
      input.dueAt ?? null,
    );

  const id = Number(result.lastInsertRowid);
  if (input.tags && input.tags.length > 0) setTags(id, input.tags);

  return getNote(id)!;
}

export function updateNote(id: number, patch: NoteInput): Note | null {
  const existing = getNote(id);
  if (!existing) return null;

  const title = patch.title ?? existing.title;
  const prepared =
    patch.body !== undefined ? prepareBody(patch.body) : { body: existing.body, bodyText: existing.bodyText };
  const done = patch.done ?? existing.done;
  const pinned = patch.pinned ?? existing.pinned;
  const dueAt = patch.dueAt !== undefined ? patch.dueAt : existing.dueAt;

  db.query(
    "UPDATE notes SET title = ?, title_fold = ?, body = ?, body_text = ?, body_fold = ?, done = ?, pinned = ?, due_at = ?, updated_at = ? WHERE id = ?",
  ).run(
    title,
    foldVietnamese(title),
    prepared.body,
    prepared.bodyText,
    foldVietnamese(prepared.bodyText),
    done ? 1 : 0,
    pinned ? 1 : 0,
    dueAt,
    new Date().toISOString(),
    id,
  );

  if (patch.tags) setTags(id, patch.tags);
  return getNote(id);
}

export function trashNote(id: number): Note | null {
  const note = getNote(id);
  if (!note || note.deletedAt) return null;
  const now = new Date().toISOString();
  db.query("UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
  return getNote(id);
}

export function restoreNote(id: number): Note | null {
  const note = getNote(id);
  if (!note || !note.deletedAt) return null;
  db.query("UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  return getNote(id);
}

export function archiveNote(id: number): Note | null {
  const note = getNote(id);
  if (!note || note.deletedAt) return null;
  const now = new Date().toISOString();
  db.query("UPDATE notes SET archived_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
  return getNote(id);
}

export function unarchiveNote(id: number): Note | null {
  const note = getNote(id);
  if (!note || note.deletedAt || !note.archivedAt) return null;
  db.query("UPDATE notes SET archived_at = NULL, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  return getNote(id);
}

export function purgeNote(id: number): boolean {
  const note = getNote(id);
  if (!note || !note.deletedAt) return false;
  removeAttachmentFiles(id);
  const result = db.query("DELETE FROM notes WHERE id = ?").run(id);
  if (result.changes > 0) pruneTags();
  return result.changes > 0;
}

export const TRASH_RETENTION_DAYS = 30;

export function purgeExpired(days = TRASH_RETENTION_DAYS): number {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const expired = db
    .query<{ id: number }>("SELECT id FROM notes WHERE deleted_at IS NOT NULL AND deleted_at < ?")
    .all(cutoff);
  for (const note of expired) removeAttachmentFiles(note.id);
  const result = db.query("DELETE FROM notes WHERE deleted_at IS NOT NULL AND deleted_at < ?").run(cutoff);
  if (result.changes > 0) pruneTags();
  return result.changes;
}

export function listAttachments(noteId: number): Attachment[] {
  return db
    .query<RawAttachment>(
      "SELECT id, note_id, name, mime, size, created_at FROM attachments WHERE note_id = ? ORDER BY id ASC",
    )
    .all(noteId)
    .map(toAttachment);
}

export type StoredAttachment = Attachment & { storedName: string };

export function getStoredAttachment(id: number): StoredAttachment | null {
  const row = db
    .query<RawAttachment & { stored_name: string }>(
      "SELECT id, note_id, name, mime, size, stored_name, created_at FROM attachments WHERE id = ?",
    )
    .get(id);
  if (!row) return null;
  return { ...toAttachment(row), storedName: row.stored_name };
}

export function addAttachment(input: {
  noteId: number;
  name: string;
  mime: string;
  size: number;
  storedName: string;
}): Attachment | null {
  const note = getNote(input.noteId);
  if (!note || note.deletedAt) return null;
  mkdirSync(`${ATTACHMENTS_DIR}/${input.noteId}`, { recursive: true });
  const result = db
    .query(
      "INSERT INTO attachments (note_id, name, mime, size, stored_name, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(input.noteId, input.name, input.mime, input.size, input.storedName, new Date().toISOString());
  db.query("UPDATE notes SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), input.noteId);
  const row = db
    .query<RawAttachment>("SELECT id, note_id, name, mime, size, created_at FROM attachments WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  return row ? toAttachment(row) : null;
}

export function deleteAttachment(id: number): boolean {
  const attachment = getStoredAttachment(id);
  if (!attachment) return false;
  try {
    unlinkSync(`${ATTACHMENTS_DIR}/${attachment.noteId}/${attachment.storedName}`);
  } catch {
    // Tệp có thể đã bị xoá tay; vẫn dọn bản ghi.
  }
  const result = db.query("DELETE FROM attachments WHERE id = ?").run(id);
  if (result.changes > 0) {
    db.query("UPDATE notes SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), attachment.noteId);
  }
  return result.changes > 0;
}

export function removeAttachmentFiles(noteId: number): void {
  try {
    rmSync(`${ATTACHMENTS_DIR}/${noteId}`, { recursive: true, force: true });
  } catch {
    // Bỏ qua lỗi hệ thống tệp khi dọn thùng rác.
  }
}

export type DueNote = { id: number; title: string; dueAt: string };

export function dueNotes(): DueNote[] {
  return db
    .query<{ id: number; title: string; due_at: string }>(
      `SELECT id, title, due_at FROM notes
       WHERE deleted_at IS NULL AND archived_at IS NULL AND done = 0 AND due_at IS NOT NULL
       ORDER BY due_at ASC`,
    )
    .all()
    .map((row) => ({ id: row.id, title: row.title, dueAt: row.due_at }));
}

function tagKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

export function setTags(noteId: number, tags: string[]): void {
  const names = normalizeTags(tags);
  db.transaction(() => {
    const existing = db.query<{ id: number; name: string }>("SELECT id, name FROM tags").all();
    const byKey = new Map(existing.map((tag) => [tagKey(tag.name), tag.id]));

    db.query("DELETE FROM note_tags WHERE note_id = ?").run(noteId);
    for (const name of names) {
      const key = tagKey(name);
      let tagId = byKey.get(key);
      if (tagId === undefined) {
        const inserted = db.query<{ id: number }>("INSERT INTO tags (name) VALUES (?) RETURNING id").get(name);
        if (!inserted) continue;
        tagId = inserted.id;
        byKey.set(key, tagId);
      }
      db.query("INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)").run(noteId, tagId);
    }
    pruneTags();
  })();
}

function pruneTags(): void {
  db.exec("DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)");
}

export function listTags(): TagCount[] {
  return db
    .query<TagCount>(
      `SELECT t.name AS name, COUNT(nt.note_id) AS count
       FROM tags t
       JOIN note_tags nt ON nt.tag_id = t.id
       JOIN notes n ON n.id = nt.note_id AND n.deleted_at IS NULL AND n.archived_at IS NULL
       GROUP BY t.id
       ORDER BY count DESC, t.name COLLATE NOCASE ASC`,
    )
    .all();
}

export function stats(): Stats {
  const row = db
    .query<{
      total: number | null;
      active: number | null;
      done: number | null;
      archived: number | null;
      trash: number | null;
    }>(
      `SELECT SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS total,
              SUM(CASE WHEN deleted_at IS NULL AND archived_at IS NULL AND done = 0 THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN deleted_at IS NULL AND archived_at IS NULL AND done = 1 THEN 1 ELSE 0 END) AS done,
              SUM(CASE WHEN deleted_at IS NULL AND archived_at IS NOT NULL THEN 1 ELSE 0 END) AS archived,
              SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash
       FROM notes`,
    )
    .get();
  return {
    total: row?.total ?? 0,
    active: row?.active ?? 0,
    done: row?.done ?? 0,
    archived: row?.archived ?? 0,
    trash: row?.trash ?? 0,
  };
}

export function wipeAll(): void {
  db.transaction(() => {
    db.exec("DELETE FROM notes; DELETE FROM tags;");
  })();
  try {
    rmSync(ATTACHMENTS_DIR, { recursive: true, force: true });
    mkdirSync(ATTACHMENTS_DIR, { recursive: true });
  } catch {
    // Bỏ qua lỗi hệ thống tệp khi dọn dữ liệu test.
  }
}

export function closeDatabase(): void {
  db.close();
}
