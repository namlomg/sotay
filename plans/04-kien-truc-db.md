# 04 — Kiến trúc & DB

Cập nhật: 2026-10-27

## Cây tệp

```
retro-notes/
  package.json          # 0 dependency
  tsconfig.json         # strict, types: [] (tự khai báo Bun trong types/bun.d.ts)
  types/bun.d.ts        # khai báo tối thiểu cho Bun + node:fs
  plans/                # tài liệu này
  data/notes.db         # SQLite (tự tạo), WAL
  public/
    styles.css          # CSS thuần, design token
    app.js              # do Bun.build sinh ra
  src/
    server.ts           # Bun.serve + router + API, viết tay
    db.ts               # schema, migration, truy vấn SQL
    build-client.ts     # Bun.build client
    shared/
      types.ts          # kiểu dùng chung server/client
      render.ts         # escapeHtml + render item/thẻ (SSR + client dùng lại)
    views/layout.ts     # HTML shell
    client/app.ts       # logic DOM thuần
```

## Stack

- Runtime: Bun 1.4.4 (TypeScript chạy trực tiếp).
- Server: `Bun.serve`, router tự viết bằng `URL` + regex.
- DB: `bun:sqlite` (SQLite 3, WAL, foreign keys bật).
- Client: TypeScript → 1 file JS, không framework.
- 0 gói npm, kể cả devDependency (types tự viết).

## Schema

```sql
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  created_at TEXT NOT NULL,          -- ISO 8601
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_notes_order ON notes (pinned DESC, updated_at DESC);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE note_tags (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
  PRIMARY KEY (note_id, tag_id)
);
CREATE INDEX idx_note_tags_tag ON note_tags (tag_id);

CREATE VIRTUAL TABLE notes_fts USING fts5 (
  title, body,
  content='notes', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);
-- 3 trigger notes_ai / notes_ad / notes_au đồng bộ FTS
```

Ghi chú:

- `note_tags` chuẩn hoá nhiều-nhiều, không lưu CSV.
- Thẻ mồ côi được dọn sau mỗi lần ghi/xoá (`pruneTags`).
- `PRAGMA user_version = 1`; lần đầu chạy `INSERT INTO notes_fts(notes_fts) VALUES('rebuild')`.

## API

| Method | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/` | HTML SSR theo `?filter=&q=&tag=` |
| GET | `/api/notes?filter=&q=&tag=` | `{ notes, tags, stats }` |
| POST | `/api/notes` | Tạo, trả `{ note }` 201 |
| PATCH | `/api/notes/:id` | Cập nhật một phần, trả `{ note }` |
| DELETE | `/api/notes/:id` | Xoá, trả `{ ok: true }` |
| GET | `/styles.css`, `/app.js` | Tệp tĩnh |

Bảo vệ: giới hạn body 250KB, cắt `title` 120 ký tự, `body` 20.000 ký tự, tối đa 8 thẻ, id phải là số nguyên dương.

## Tìm kiếm

- Chuỗi người dùng → tách token → escape → `"token"*` nối bằng `AND` (tiền tố, an toàn cú pháp FTS).
- `snippet(..., char(1), char(2), '…', 14)` rồi escape HTML, thay marker thành `<mark>`.
- Không nối SQL trực tiếp từ input; tham số luôn truyền qua binding.

## Quyết định & phương án bị loại

| Quyết định | Phương án loại | Lý do |
| --- | --- | --- |
| Bun + bun:sqlite | Node + better-sqlite3 | Ít cài đặt, TS native, có sẵn build client |
| Drizzle/Prisma | ORM | 0 dependency, FTS5 cần SQL thô |
| CSS thuần | Tailwind | Yêu cầu không thư viện |
| VT323 | Press Start 2P | Press Start 2P không có glyph tiếng Việt |
| SSR + JSON | SPA thuần | Tải nhanh, vẫn dùng được khi JS lỗi |
| SQLite | Postgres/Turso | Local 1 người dùng, không cần process DB |

## Đường nâng cấp

1. Thêm cột/bảng: tăng `user_version`, viết migration tuần tự trong `db.ts`.
2. Online: đổi driver sang `@libsql/client` (Turso), giữ nguyên SQL và schema.
3. Đóng gói: `Bun.build` production + service worker tự viết cho PWA.
