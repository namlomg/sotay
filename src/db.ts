import { Database } from "bun:sqlite";
import { mkdirSync, rmSync, unlinkSync } from "node:fs";
import { htmlToText, plainTextToHtml, sanitizeHtml } from "./shared/html.ts";
import { decryptText, encryptText, vaultReady } from "./vault.ts";
import type { Attachment, Filter, ListOptions, Note, NoteInput, NoteVersion, Stats, TagCount, Task } from "./shared/types.ts";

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
  vault: number;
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

if (userVersion() < 6) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS note_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note_id INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      body_text TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      done INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      due_at TEXT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_note_versions_note ON note_versions (note_id, id DESC);
    PRAGMA user_version = 6;
  `);
}

if (userVersion() < 7) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS note_links (
      source_id INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
      target_title TEXT NOT NULL,
      target_fold TEXT NOT NULL,
      target_id INTEGER NULL REFERENCES notes (id) ON DELETE SET NULL,
      PRIMARY KEY (source_id, target_fold)
    );
    CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links (target_fold, target_id);
    PRAGMA user_version = 7;
  `);

  const rows = db.query<{ id: number; body_text: string }>("SELECT id, body_text FROM notes").all();
  const insert = db.query("INSERT OR IGNORE INTO note_links (source_id, target_title, target_fold) VALUES (?, ?, ?)");
  for (const row of rows) {
    for (const title of extractWikiTitles(row.body_text)) {
      insert.run(row.id, title, foldVietnamese(title));
    }
  }
}

if (userVersion() < 8) {
  const noteColumns = db.query<{ name: string }>("PRAGMA table_info(notes)").all().map((row) => row.name);
  if (!noteColumns.includes("vault")) {
    db.exec("ALTER TABLE notes ADD COLUMN vault INTEGER NOT NULL DEFAULT 0 CHECK (vault IN (0, 1));");
  }
  const versionColumns = db.query<{ name: string }>("PRAGMA table_info(note_versions)").all().map((row) => row.name);
  if (!versionColumns.includes("vault")) {
    db.exec("ALTER TABLE note_versions ADD COLUMN vault INTEGER NOT NULL DEFAULT 0;");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_notes_vault ON notes (vault); PRAGMA user_version = 8;");
}

const TAG_CSV = `(SELECT group_concat(t.name, ',')
  FROM note_tags nt
  JOIN tags t ON t.id = nt.tag_id
  WHERE nt.note_id = n.id)`;

const BASE_COLUMNS = `n.id, n.title, n.body, n.body_text, n.due_at, n.done, n.pinned, n.created_at, n.updated_at, n.deleted_at, n.archived_at, n.vault, ${TAG_CSV} AS tag_csv`;

function toNote(row: RawNote): Note {
  const vault = row.vault === 1;
  let title = row.title;
  let body = row.body;
  let bodyText = row.body_text;
  if (vault) {
    try {
      title = decryptText(row.title);
      body = decryptText(row.body);
      bodyText = htmlToText(body);
    } catch {
      title = "[KHOÁ] Không mở được ghi chú";
      body = "<p>Kiểm tra biến môi trường SOTAY_VAULT_KEY rồi khởi động lại.</p>";
      bodyText = "Kiểm tra biến môi trường SOTAY_VAULT_KEY rồi khởi động lại.";
    }
  }
  return {
    id: row.id,
    title,
    body,
    bodyText,
    tags: row.tag_csv ? row.tag_csv.split(",").filter(Boolean) : [],
    done: row.done === 1,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    archivedAt: row.archived_at ?? null,
    dueAt: row.due_at ?? null,
    vault,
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

  if (options.pinned) where.push("n.pinned = 1");

  if (options.due) {
    const now = new Date();
    if (options.due === "none") {
      where.push("n.due_at IS NULL");
    } else if (options.due === "overdue") {
      where.push("n.due_at IS NOT NULL AND n.due_at < ? AND n.done = 0");
      params.push(now.toISOString());
    } else if (options.due === "today") {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const end = new Date(start.getTime() + 86_400_000);
      where.push("n.due_at >= ? AND n.due_at < ?");
      params.push(start.toISOString(), end.toISOString());
    } else {
      const end = new Date(now.getTime() + 7 * 86_400_000);
      where.push("n.due_at >= ? AND n.due_at < ?");
      params.push(now.toISOString(), end.toISOString());
    }
  }

  if (query) {
    where.push("n.vault = 0");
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

type RawVersion = {
  id: number;
  note_id: number;
  title: string;
  body: string;
  body_text: string;
  tags: string;
  done: number;
  pinned: number;
  due_at: string | null;
  vault: number;
  created_at: string;
};

const VERSION_INTERVAL_MS = 5 * 60_000;
const VERSION_KEEP = 100;

function sameVersion(a: Note, b: NoteVersion): boolean {
  return (
    a.title === b.title &&
    a.body === b.body &&
    a.done === b.done &&
    a.pinned === b.pinned &&
    (a.dueAt ?? null) === (b.dueAt ?? null) &&
    a.tags.join(",") === b.tags.join(",")
  );
}

function toVersion(row: RawVersion): NoteVersion {
  const vault = row.vault === 1;
  let title = row.title;
  let body = row.body;
  let bodyText = row.body_text;
  if (vault) {
    try {
      title = decryptText(row.title);
      body = decryptText(row.body);
      bodyText = htmlToText(body);
    } catch {
      title = "[KHOÁ] Không mở được phiên bản";
      body = "";
      bodyText = "";
    }
  }
  return {
    id: row.id,
    noteId: row.note_id,
    title,
    body,
    bodyText,
    tags: row.tags ? row.tags.split(",").filter(Boolean) : [],
    done: row.done === 1,
    pinned: row.pinned === 1,
    dueAt: row.due_at ?? null,
    vault,
    createdAt: row.created_at,
  };
}

export function snapshotNote(id: number, force = false): NoteVersion | null {
  const note = getNote(id);
  if (!note) return null;
  const latestRow = db
    .query<RawVersion>("SELECT * FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 1")
    .get(id);
  const latest = latestRow ? toVersion(latestRow) : null;
  if (latest) {
    if (sameVersion(note, latest)) return latest;
    if (!force && Date.now() - Date.parse(latest.createdAt) < VERSION_INTERVAL_MS) return latest;
  }

  const createdAt = new Date().toISOString();
  const protectedVersion = protectFields(note.title, note.body, note.bodyText, note.vault);
  const result = db
    .query(
      "INSERT INTO note_versions (note_id, title, body, body_text, tags, done, pinned, due_at, vault, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      id,
      protectedVersion.title,
      protectedVersion.body,
      protectedVersion.body_text,
      note.tags.join(","),
      note.done ? 1 : 0,
      note.pinned ? 1 : 0,
      note.dueAt,
      protectedVersion.vault,
      createdAt,
    );
  db.query(
    `DELETE FROM note_versions WHERE note_id = ? AND id NOT IN (
      SELECT id FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT ${VERSION_KEEP}
    )`,
  ).run(id, id);
  const row = db
    .query<RawVersion>("SELECT * FROM note_versions WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  return row ? toVersion(row) : null;
}

export function listVersions(noteId: number): NoteVersion[] {
  return db
    .query<RawVersion>("SELECT * FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 100")
    .all(noteId)
    .map(toVersion);
}

export function extractWikiTitles(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\[\[([^\[\]\n]{1,120})\]\]/g)) {
    const title = match[1]?.trim();
    if (title) found.add(title);
    if (found.size >= 50) break;
  }
  return [...found];
}

function resolveWikiTitle(title: string): number | null {
  const row = db
    .query<{ id: number }>("SELECT id FROM notes WHERE title_fold = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1")
    .get(foldVietnamese(title));
  return row?.id ?? null;
}

function refreshWikiLinks(sourceId: number, bodyText: string): void {
  db.query("DELETE FROM note_links WHERE source_id = ?").run(sourceId);
  const insert = db.query(
    "INSERT OR IGNORE INTO note_links (source_id, target_title, target_fold, target_id) VALUES (?, ?, ?, ?)",
  );
  for (const title of extractWikiTitles(bodyText)) {
    insert.run(sourceId, title, foldVietnamese(title), resolveWikiTitle(title));
  }
}

export function noteLinks(noteId: number): {
  backlinks: { id: number; title: string }[];
  outgoing: { title: string; id: number | null }[];
} {
  const note = getNote(noteId);
  if (!note) return { backlinks: [], outgoing: [] };
  const fold = foldVietnamese(note.title);
  const backlinks = db
    .query<{ id: number; title: string; vault: number }>(
      `SELECT DISTINCT n.id, n.title, n.vault
       FROM note_links l
       JOIN notes n ON n.id = l.source_id
       WHERE n.deleted_at IS NULL AND n.id != ? AND (l.target_fold = ? OR l.target_id = ?)
       ORDER BY n.updated_at DESC
       LIMIT 50`,
    )
    .all(noteId, fold, noteId)
    .map((row) => {
      let title = row.title;
      if (row.vault === 1) {
        try {
          title = decryptText(row.title);
        } catch {
          title = "[KHOÁ]";
        }
      }
      return { id: row.id, title };
    });

  const outgoing = db
    .query<{ target_title: string; target_id: number | null }>(
      "SELECT target_title, target_id FROM note_links WHERE source_id = ? ORDER BY target_title COLLATE NOCASE",
    )
    .all(noteId)
    .map((row) => ({ title: row.target_title, id: row.target_id ?? resolveWikiTitle(row.target_title) }));

  return { backlinks, outgoing };
}

export function restoreVersion(noteId: number, versionId: number): Note | null {
  const version = db
    .query<RawVersion>("SELECT * FROM note_versions WHERE id = ? AND note_id = ?")
    .get(versionId, noteId);
  if (!version) return null;
  if (!getNote(noteId)) return null;
  const versionNote = toVersion(version);

  snapshotNote(noteId, true);
  const updated = updateNote(noteId, {
    title: versionNote.title,
    body: versionNote.body,
    tags: versionNote.tags,
    done: versionNote.done,
    pinned: versionNote.pinned,
    dueAt: versionNote.dueAt,
    vault: versionNote.vault,
  });
  return updated;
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

function protectFields(title: string, body: string, bodyText: string, vault: boolean) {
  if (!vault) {
    return {
      title,
      title_fold: foldVietnamese(title),
      body,
      body_text: bodyText,
      body_fold: foldVietnamese(bodyText),
      vault: 0,
    };
  }
  if (!vaultReady()) throw new Error("Chưa đặt SOTAY_VAULT_KEY nên không lưu được ghi chú khoá");
  return {
    title: encryptText(title),
    title_fold: "",
    body: encryptText(body),
    body_text: "",
    body_fold: "",
    vault: 1,
  };
}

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
  const fields = protectFields(title, prepared.body, prepared.bodyText, input.vault === true);
  const values = [
    fields.title,
    fields.title_fold,
    fields.body,
    fields.body_text,
    fields.body_fold,
    input.done ? 1 : 0,
    input.pinned ? 1 : 0,
    input.createdAt,
    input.updatedAt,
    input.deletedAt,
    input.archivedAt ?? null,
    input.dueAt ?? null,
    fields.vault,
  ] as const;

  const result =
    id !== undefined
      ? db
          .query(
            "INSERT INTO notes (id, title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, deleted_at, archived_at, due_at, vault) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(id, ...values)
      : db
          .query(
            "INSERT INTO notes (title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, deleted_at, archived_at, due_at, vault) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(...values);

  const noteId = Number(result.lastInsertRowid);
  if (input.tags && input.tags.length > 0) setTags(noteId, input.tags);
  refreshWikiLinks(noteId, prepared.bodyText);
  return getNote(noteId);
}

export function createNote(input: NoteInput): Note {
  const now = new Date().toISOString();
  const prepared = prepareBody(input.body);
  const title = input.title ?? "";
  const fields = protectFields(title, prepared.body, prepared.bodyText, input.vault === true);
  const result = db
    .query(
      "INSERT INTO notes (title, title_fold, body, body_text, body_fold, done, pinned, created_at, updated_at, due_at, vault) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      fields.title,
      fields.title_fold,
      fields.body,
      fields.body_text,
      fields.body_fold,
      input.done ? 1 : 0,
      input.pinned ? 1 : 0,
      now,
      now,
      input.dueAt ?? null,
      fields.vault,
    );

  const id = Number(result.lastInsertRowid);
  if (input.tags && input.tags.length > 0) setTags(id, input.tags);
  refreshWikiLinks(id, prepared.bodyText);
  snapshotNote(id, true);

  return getNote(id)!;
}

export function updateNote(id: number, patch: NoteInput): Note | null {
  const existing = getNote(id);
  if (!existing) return null;
  snapshotNote(id);

  const title = patch.title ?? existing.title;
  const prepared =
    patch.body !== undefined ? prepareBody(patch.body) : { body: existing.body, bodyText: existing.bodyText };
  const done = patch.done ?? existing.done;
  const pinned = patch.pinned ?? existing.pinned;
  const dueAt = patch.dueAt !== undefined ? patch.dueAt : existing.dueAt;
  const vault = patch.vault ?? existing.vault;
  const fields = protectFields(title, prepared.body, prepared.bodyText, vault);

  db.query(
    "UPDATE notes SET title = ?, title_fold = ?, body = ?, body_text = ?, body_fold = ?, done = ?, pinned = ?, due_at = ?, vault = ?, updated_at = ? WHERE id = ?",
  ).run(
    fields.title,
    fields.title_fold,
    fields.body,
    fields.body_text,
    fields.body_fold,
    done ? 1 : 0,
    pinned ? 1 : 0,
    dueAt,
    fields.vault,
    new Date().toISOString(),
    id,
  );

  if (patch.tags) setTags(id, patch.tags);
  refreshWikiLinks(id, prepared.bodyText);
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

export function dailyNote(now = new Date()): Note {
  const title = `Nhật ký ${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const fold = foldVietnamese(title);
  const existing = db
    .query<{ id: number }>("SELECT id FROM notes WHERE title_fold = ? AND deleted_at IS NULL LIMIT 1")
    .get(fold);
  if (existing) return getNote(existing.id)!;

  return createNote({
    title,
    body: "<p>Hôm nay:</p><p><br></p><p>Việc cần làm:</p>",
    tags: ["nhật ký"],
  });
}

export function reviewNotes(limit = 5): Note[] {
  const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return mapNotes(
    db
      .query<RawNote>(
        `SELECT ${BASE_COLUMNS}, NULL AS snippet
         FROM notes n
         WHERE n.deleted_at IS NULL AND n.archived_at IS NULL AND n.done = 0 AND n.updated_at < ?
         ORDER BY COALESCE(n.due_at, n.updated_at) ASC
         LIMIT ?`,
      )
      .all(cutoff, Math.max(1, Math.min(20, limit))),
  );
}

export function touchNote(id: number): Note | null {
  const note = getNote(id);
  if (!note) return null;
  db.query("UPDATE notes SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  return getNote(id);
}

function taskPattern(): RegExp {
  return /<li\b[^>]*\bdata-check="(true|false)"[^>]*>([\s\S]*?)<\/li>/gi;
}

export function listTasks(limit = 200): Task[] {
  const rows = db
    .query<{ id: number; title: string; body: string }>(
      "SELECT id, title, body FROM notes WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 500",
    )
    .all();
  const tasks: Task[] = [];
  for (const row of rows) {
    let index = 0;
    for (const match of row.body.matchAll(taskPattern())) {
      tasks.push({
        noteId: row.id,
        noteTitle: row.title,
        index,
        text: htmlToText(match[2] ?? ""),
        done: match[1] === "true",
      });
      index += 1;
      if (tasks.length >= limit) return tasks;
    }
  }
  return tasks;
}

export function toggleTask(noteId: number, index: number, done: boolean): Note | null {
  const note = getNote(noteId);
  if (!note) return null;
  const match = [...note.body.matchAll(taskPattern())][index];
  if (!match || match.index === undefined) return null;
  const replacement = match[0].replace(/data-check="(true|false)"/i, `data-check="${done ? "true" : "false"}"`);
  const body = note.body.slice(0, match.index) + replacement + note.body.slice(match.index + match[0].length);
  return updateNote(noteId, { body });
}

export function listAttachments(noteId: number): Attachment[] {  return db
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
