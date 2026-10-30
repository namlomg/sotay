# 05 — Kế hoạch sửa rủi ro & mở rộng tính năng

Cập nhật: 2026-10-27 · Trạng thái: **CHỜ DUYỆT** (chưa sửa code)

## 1. Mục tiêu

1. Đóng các rủi ro đã ghi ở `01-ke-hoach.md` và `02-tinh-nang.md` trước khi thêm tính năng.
2. Bổ sung tính năng theo mức ưu tiên, không phá vỡ 3 ràng buộc: 0 dependency, SQLite local, giao diện retro.
3. Mỗi thay đổi phải có cách kiểm chứng rõ ràng.

## 2. Nguyên tắc

- Sửa rủi ro dữ liệu (mất ghi chú, lộ dữ liệu) trước rủi ro giao diện.
- Mọi thay đổi schema đi kèm migration tăng `PRAGMA user_version`, không xoá dữ liệu.
- Tính năng mới chỉ thêm khi đã có test cho phần dữ liệu liên quan.
- Giữ 1 màu nhấn, viền 1px, không đổ bóng nặng.

## 3. Bảng rủi ro & cách xử lý

| Mã | Rủi ro | Ảnh hưởng | Cách fix | Kiểm chứng | Công | Ưu tiên |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Server bind mọi interface (`0.0.0.0`) | Máy khác trong LAN đọc/sửa/xoá được ghi chú | `Bun.serve({ hostname: "127.0.0.1" })`, ghi rõ trong README | `netstat` chỉ thấy 127.0.0.1:3123 | S | P0 |
| R2 | Xoá là xoá thật | Mất dữ liệu không cứu được | Xoá mềm `deleted_at`, tab Thùng rác, hoàn tác 10s, tự dọn sau 30 ngày | Xoá → thấy trong thùng rác → khôi phục → nội dung nguyên vẹn | M | P0 |
| R3 | Tìm "dung" không khớp "dùng", "đi" không khớp "di" | Tìm tiếng Việt sai | Thêm cột `title_fold`/`body_fold` (bỏ dấu, đ→d) + FTS 4 cột | Search `dung`, `di`, `duong` đều ra kết quả đúng | M | P0 |
| R4 | Mất nháp khi rớt mạng/đóng tab | Mất nội dung đang gõ | Nháp `localStorage` theo id + hàng đợi lưu lại + banner offline | Ngắt mạng, gõ, tải lại → khôi phục nháp | M | P0 |
| R5 | Không có test | Sửa gì cũng có thể vỡ ngầm | `bun:test`, DB tách qua `DB_PATH`, test DB + API | `bun test` xanh toàn bộ | M | P0 |
| R6 | Google Fonts cần mạng | Mất font, rơi về monospace, layout lệch | Tự host woff2 (VT323 + IBM Plex Mono, subset Vietnamese), `@font-face`, preload | Chặn mạng vẫn đúng font | S | P0 |
| R7 | Không có bản sao lưu | Ổ hỏng là mất hết | Xuất JSON toàn bộ + xuất Markdown; nhập lại JSON | Xuất → xoá DB → nhập → dữ liệu khớp | M | P0 |
| R8 | Modal không trap focus, thiếu ARIA | Khó dùng bàn phím/trình đọc màn hình | Trap focus, Esc, trả focus, `aria-live` cho toast | Tab không thoát khỏi modal | S | P1 |
| R9 | Thẻ nhận ký tự lạ | Thẻ rác, vỡ layout | Whitelist chữ/số Unicode + khoảng trắng + `-` `_`, gộp trùng không phân biệt hoa thường | Nhập `a/b<c>` → lưu `abc` | S | P1 |
| R10 | Không phân trang (limit 500) | 500+ ghi chú là mất phần cuối | Con trỏ `(pinned, updated_at, id)` + "Tải thêm" | 600 ghi chú vẫn xem được hết | M | P1 |
| R11 | Không có CSP/giới hạn tần suất | Dù local vẫn nên siết | Header CSP, `X-Content-Type-Options`, rate limit 60 req/phút/IP | Header kiểm tra bằng `curl -I` | S | P1 |
| R12 | Console PowerShell hiển thị sai dấu | Tưởng app treo/lỗi | `chcp 65001`, script `dev:ps1`, ghi chú trong README | Log tiếng Việt đúng | XS | P2 |
| R13 | `beforeunload` chỉ cứu ghi chú mới | Đóng tab mất thay đổi | Dùng chung cơ chế nháp R4 cho mọi ghi chú | Gõ rồi F5 → còn nháp | S | P0 |

Ghi chú kỹ thuật R3 (theo tài liệu SQLite FTS5): `remove_diacritics 2` xử lý được dấu Latin nhưng **không** gộp `đ/Đ` (ký tự có gạch ngang, không phải dấu kết hợp). Vì vậy phải fold bằng JS: `NFD → bỏ U+0300–U+036F → đ/Đ → d → lowercase`.

## 4. Chi tiết kỹ thuật các fix lớn

### R2 — Xoá mềm & thùng rác (schema v2)

```sql
ALTER TABLE notes ADD COLUMN deleted_at TEXT NULL;
CREATE INDEX idx_notes_alive ON notes (deleted_at, pinned DESC, updated_at DESC);
```

- `listNotes` mặc định `deleted_at IS NULL`; filter `trash` thì `deleted_at IS NOT NULL`.
- `DELETE /api/notes/:id` → set `deleted_at = now` (trả `{ note }`).
- `POST /api/notes/:id/restore` → `deleted_at = NULL`.
- `DELETE /api/notes/:id/purge` → xoá thật (chỉ từ thùng rác).
- Toast sau xoá có nút **HOÀN TÁC** (10 giây) gọi restore.
- Tự dọn: `deleted_at < now - 30 ngày` khi khởi động.
- Tìm kiếm/thống kê loại ghi chú đã xoá; sidebar thêm mục "Thùng rác".

### R3 — Tìm tiếng Việt không dấu (schema v3)

```sql
ALTER TABLE notes ADD COLUMN title_fold TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN body_fold  TEXT NOT NULL DEFAULT '';
CREATE VIRTUAL TABLE notes_fts_v2 USING fts5(
  title, body, title_fold, body_fold,
  content='notes', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);
```

- Ghi/ghi đè: tính `fold(title)`, `fold(body)` trong `db.ts` trước khi `INSERT/UPDATE`.
- Migration: backfill toàn bộ hàng, tạo lại trigger, `rebuild`.
- Query: mỗi token sinh `(title:tok* OR body:tok* OR title_fold:tok* OR body_fold:tok*)`, nối bằng `AND`.
- `snippet` lấy từ cột gốc → câu có dấu vẫn tô sáng; truy vấn không dấu có thể không tô sáng nhưng vẫn đúng kết quả (ghi rõ trong docs).
- Test: `dung` ↔ `dùng`, `di` ↔ `đi`, `duong` ↔ `đường`, `NGUYEN` ↔ `Nguyễn`.

### R4/R13 — Nháp & hàng đợi lưu

- Key: `draft:<id|new>`; lưu `{ title, body, tags, done, baseUpdatedAt, at }`, debounce 400ms.
- Khi mở editor: nếu có nháp mới hơn `updatedAt` → hỏi "Khôi phục nháp?" (modal nhỏ).
- Lưu lỗi mạng: giữ nháp, thêm vào hàng đợi, thử lại backoff 1s/2s/4s/8s, tối đa 5 lần.
- Sự kiện `online` → đẩy hàng đợi; `offline` → banner "Đang ngoại tuyến, thay đổi được giữ tạm".
- Xung đột: nếu `updatedAt` server mới hơn `baseUpdatedAt` → cảnh báo, cho chọn giữ bản này/bản kia (v1: ưu tiên bản đang gõ).

### R5 — Test

- `src/db.ts` nhận đường dẫn qua `Bun.env.DB_PATH` (mặc định `data/notes.db`).
- `tests/db.test.ts`: CRUD, thẻ (hoa/thường, gộp), done/pin, FTS có dấu/không dấu, xoá mềm/khôi phục/purge, thống kê.
- `tests/api.test.ts`: khởi động server cổng ngẫu nhiên, test 200/201/400/404/413, escape XSS.
- `bun test` trong `package.json`; không thêm dependency.

### R6 — Font tự host

- Tải woff2 `VT323` và `IBM Plex Mono` (400/600), subset `latin` + `vietnamese` từ Google Fonts (giấy phép OFL).
- Lưu `public/fonts/`, khai báo `@font-face` với `unicode-range` cho Vietnamese.
- Bỏ `<link>` Google, thêm `<link rel="preload" as="font">`.

### R7 — Xuất / nhập

- `GET /api/export?format=json` → tải `ghi-chu-YYYYMMDD.json` (kèm `schemaVersion`, gồm cả thùng rác).
- `GET /api/export?format=markdown` → một tệp `.md` (mỗi ghi chú một mục `##`, metadata thẻ/ngày/trạng thái, mục riêng cho thùng rác).
- `POST /api/import` → tối đa 20 MB, kiểm tra `schemaVersion`, chống trùng theo `id` hoặc theo `(title, created_at)`, trả báo cáo `{ added, skipped, failed, errors }`.
- UI: nút `JSON` / `.MD` / `NHẬP` trong sidebar; nhập xong tự làm mới và hiện báo cáo.

### R8 — A11y

- Hàm `trapFocus(modal)` dùng chung, `aria-modal`, `aria-labelledby`, trả focus khi đóng.
- Toast container `aria-live="polite"`; lỗi dùng `role="alert"`.
- Kiểm tra tương phản ≥ 4.5:1 cho chữ thường; vùng chạm ≥ 44px trên mobile.

### R10 — Phân trang

- `GET /api/notes?cursor=<base64(pinned,updated_at,id)>&limit=50`.
- UI: nút "TẢI THÊM" cuối danh sách, giữ vị trí cuộn.
- SSR trang đầu vẫn như hiện tại.

### R11 — Header & giới hạn

- `Content-Security-Policy: default-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:`
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
- Rate limit trong bộ nhớ: 60 req/phút/IP cho `/api/*`, trả 429.

## 5. Nghiên cứu tính năng (đối chiếu app phổ biến)

Nguồn tham khảo: PCMag 2026, Bear, Google Keep, Joplin, Obsidian/Notion so sánh 2026, các app local-first (Standard Notes, Secure Notes).

| Tính năng | Ai có | Giá trị với app này | Công | Quyết định |
| --- | --- | --- | --- | --- |
| Thùng rác + khôi phục | Standard Notes, Joplin, Keep | Cao, chống mất dữ liệu | M | **Làm ngay (R2)** |
| Sắp xếp danh sách | Hầu hết | Cao, dùng hằng ngày | S | **Sprint 3** |
| Lưu trữ (archive) | Google Keep | Cao, tách việc xong khỏi rối | S | **Sprint 3** |
| Xuất/nhập dữ liệu | Tất cả | Cao, chống khoá dữ liệu | M | **Làm ngay (R7)** |
| Checklist trong ghi chú | Bear, Keep, Joplin | Cao, thay todo list | M | Sprint 3 |
| Markdown | Bear, Joplin, Obsidian | Trung bình–cao | M | Sprint 4 |
| Mẫu ghi chú | Notion, Obsidian | Trung bình | S | Sprint 4 |
| Nhắc hẹn / hạn | Keep, Joplin | Cao nhưng cần PWA + Notification | L | Sprint 5 |
| Gợi ý thẻ, màu thẻ | Keep, Bear | Trung bình | S | Sprint 4 |
| Thư mục / sổ tay | Joplin, Bear | Trung bình (đã có thẻ) | M | Cân nhắc Sprint 5 |
| Ghi chú hằng ngày | Logseq, Obsidian | Trung bình | S | Sprint 5 |
| Liên kết chéo + backlink | Obsidian, Jylos | Thấp cho v1 | L | BỎ v1 |
| Mã hoá nội dung | Standard Notes, Joplin | Cao nếu dùng máy chung | L | Cân nhắc Sprint 5 |
| Đồng bộ đa thiết bị | Hầu hết | Cao nhưng phá "local-only" | L | Sau, qua Turso |
| Cộng tác thời gian thực | Notion, Obsidian 2026 | Không cần | XL | BỎ |
| AI tóm tắt | Nhiều app 2026 | Không cần, vi phạm "không thư viện" | XL | BỎ |
| Web clipper / extension | Joplin | Không cần | L | BỎ |
| Plugin | Obsidian | Không cần | XL | BỎ |

Kết luận nghiên cứu: các app local-first thành công đều ưu tiên (1) không mất dữ liệu, (2) xuất được dữ liệu, (3) tìm kiếm nhanh, (4) offline thật. Đây chính là R2/R7/R3/R6 — nên sửa rủi ro trước khi làm Markdown/checklist/nhắc hẹn.

## 6. Lộ trình đề xuất

### Sprint 1 — An toàn dữ liệu (P0)
- [x] R1 bind `127.0.0.1`
- [x] R2 xoá mềm + thùng rác + hoàn tác
- [x] R7 xuất JSON/Markdown + nhập JSON
- [x] R5 khung test + test cho R2/R7
- **Nghiệm thu:** xoá nhầm vẫn khôi phục được; xuất rồi nhập lại không mất dữ liệu; `bun test` xanh.

### Sprint 2 — Tiếng Việt & offline (P0)
- [ ] R3 fold + FTS 4 cột + migration v3
- [ ] R4/R13 nháp localStorage + hàng đợi lưu + banner offline
- [ ] R6 font tự host
- **Nghiệm thu:** tìm không dấu ra đúng; rớt mạng không mất chữ; chặn mạng vẫn đúng font.

### Sprint 3 — Dùng hằng ngày (P1)
- [ ] Sắp xếp (cập nhật / tạo / tên / ghim)
- [ ] Lưu trữ (archive) + tab LƯU TRỮ
- [ ] Checklist trong ghi chú
- [ ] R10 phân trang "Tải thêm"
- **Nghiệm thu:** 600 ghi chú dùng mượt; checklist tick được và lưu.

### Sprint 4 — Hoàn thiện (P1)
- [ ] R8 focus trap/ARIA, R9 chuẩn hoá thẻ
- [ ] R11 CSP + rate limit
- [ ] Markdown-lite (đậm, nghiêng, danh sách, code) render an toàn
- [ ] Mẫu ghi chú + gợi ý thẻ
- [ ] R12 script PowerShell UTF-8
- **Nghiệm thu:** duyệt bàn phím toàn bộ; CSP không chặn tài nguyên; Markdown không XSS.

### Sprint 5 — Mở rộng (P2, chờ quyết)
- [ ] PWA: manifest + service worker viết tay + cài lên điện thoại
- [ ] Nhắc hẹn (Notification API)
- [ ] Sổ tay/thư mục, ghi chú hằng ngày
- [ ] Mã hoá DB bằng mật khẩu
- [ ] Đồng bộ Turso/libSQL (tuỳ chọn)

## 7. Thay đổi schema dự kiến

| Version | Thay đổi | Sprint |
| --- | --- | --- |
| v2 | `notes.deleted_at` + index | 1 |
| v3 | `notes.title_fold`, `notes.body_fold` + `notes_fts_v2` + trigger mới | 2 |
| v4 | `notes.archived_at` (hoặc `status`) | 3 |
| v5 | `notes_items` (checklist) | 3 |
| v6 | `settings` (tuỳ chọn UI, mật khẩu) | 5 |

## 8. Cần bạn chốt trước khi làm

1. Thùng rác giữ **30 ngày** rồi tự xoá — đồng ý không?
2. Có cần **Lưu trữ (archive)** riêng, hay chỉ dùng "Xong" là đủ?
3. Có cần **nhắc hẹn** không? (cần PWA + quyền Notification, làm ở Sprint 5)
4. Có cần **mã hoá DB bằng mật khẩu** không? (thêm bước mở khoá mỗi lần chạy)
5. Ưu tiên **PWA cài lên điện thoại** trước hay **Markdown/checklist** trước?
6. Có giữ ghi chú test `hiu` trong DB không, hay xoá sạch để bắt đầu?
