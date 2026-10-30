# Sổ Tay — GHI CHÚ RETRO

Ứng dụng ghi chú **local-first** chạy bằng Bun + SQLite, giao diện retro kiểu Windows 98. Dữ liệu nằm hoàn toàn trên máy bạn: không tài khoản, không cloud, không phụ thuộc dịch vụ ngoài.

[![Bun](https://img.shields.io/badge/Bun-1.x-black?logo=bun)](https://bun.sh/)
[![SQLite](https://img.shields.io/badge/SQLite-FTS5-003B57?logo=sqlite)](https://www.sqlite.org/fts5.html)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](#công-nghệ)
[![Local first](https://img.shields.io/badge/local--first-offline--ready-2f6f4e)](#dữ-liệu-và-sao-lưu)
[![Tests](https://img.shields.io/badge/tests-50%20passing-brightgreen)](#kiểm-thử)

Repo: [github.com/namlomg/sotay](https://github.com/namlomg/sotay)

---

## Mục lục

- [Ảnh chụp màn hình](#ảnh-chụp-màn-hình)
- [Tính năng](#tính-năng)
- [Công nghệ](#công-nghệ)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Dữ liệu và sao lưu](#dữ-liệu-và-sao-lưu)
- [Phím tắt](#phím-tắt)
- [API](#api)
- [Cấu trúc dự án](#cấu-trúc-dự-án)
- [Kiểm thử](#kiểm-thử)
- [Bảo mật và giới hạn](#bảo-mật-và-giới-hạn)
- [Lộ trình](#lộ-trình)

---

## Ảnh chụp màn hình

Các ảnh bên dưới được chụp từ dữ liệu demo của chính ứng dụng.

### Tổng quan

![Tổng quan giao diện](docs/screenshots/01-desktop.png)

### Soạn thảo rich text

![Trình soạn thảo rich text](docs/screenshots/02-editor.png)

### Tệp đính kèm, hạn chốt và thẻ

![Tệp đính kèm và hạn chốt](docs/screenshots/03-editor-attachments.png)

### Lưu trữ

![Tab lưu trữ](docs/screenshots/04-archive.png)

### Thùng rác và khôi phục

![Thùng rác](docs/screenshots/05-trash.png)

### Tìm kiếm tiếng Việt không dấu

Gõ `di cho` vẫn tìm được “Đi chợ”; `do dung` tìm “đồ dùng”; `duong pho` tìm “Đường phố” nhờ lớp chuẩn hoá dấu và FTS5.

![Tìm kiếm không dấu](docs/screenshots/06-search.png)

### Giao diện di động

<p align="center">
  <img src="docs/screenshots/07-mobile.png" alt="Giao diện di động" width="390">
</p>

---

## Tính năng

### Ghi chú và soạn thảo

- Tạo, sửa, xoá ghi chú với tiêu đề và nội dung.
- Trình soạn thảo **WYSIWYG** ngay trong modal:
  - In đậm, in nghiêng, gạch chân, gạch ngang.
  - Cỡ chữ, tiêu đề H2/H3, trích dẫn.
  - Danh sách có thứ tự và không thứ tự.
  - Xoá định dạng.
- Dán văn bản được chuyển thành nội dung sạch; dán ảnh từ clipboard được tải lên thành tệp đính kèm.
- Tự động lưu sau khi ngừng gõ, có trạng thái `ĐANG SỬA / ĐÃ LƯU / LƯU LỖI`.
- Nút **LƯU** ghi thay đổi và đóng modal; `Ctrl+S` lưu nhanh.
- **Bản nháp cục bộ**: nội dung đang sửa được lưu vào `localStorage`; mở lại ghi chú sẽ có nút khôi phục nháp nếu bản nháp mới hơn dữ liệu trên server.
- Khi mất mạng, bản nháp vẫn còn; ứng dụng tự thử lưu lại khi trình duyệt báo có mạng.
- Nội dung HTML được **sanitize** ở server trước khi lưu và trước khi hiển thị lại.

### Tổ chức ghi chú

- Các tab: **TẤT CẢ**, **ĐANG LÀM**, **XONG**, **LƯU TRỮ**, **THÙNG RÁC**.
- Ghim ghi chú quan trọng lên đầu danh sách.
- Đánh dấu xong / bỏ đánh dấu xong.
- Thẻ (tag) nhiều thẻ cho mỗi ghi chú, tối đa 8 thẻ; thẻ trùng hoa/thường được gộp.
- Lọc theo thẻ từ sidebar; thẻ đang chọn vẫn hiển thị kể cả khi không còn ghi chú.
- Sắp xếp danh sách:
  - Ghim trước.
  - Mới cập nhật.
  - Mới tạo.
  - Tên A–Z.
- **Lưu trữ**: ẩn ghi chú khỏi luồng làm việc nhưng vẫn giữ nguyên nội dung, thẻ và tệp; có thể bỏ lưu trữ bất cứ lúc nào.
- **Thùng rác**: xoá mềm, hoàn tác trong 10 giây, tự dọn sau 30 ngày, khôi phục hoặc xoá vĩnh viễn.
- Thống kê nhanh: tổng, đang làm, xong, lưu trữ, thùng rác.

### Tìm kiếm tiếng Việt

- SQLite **FTS5** với `unicode61 remove_diacritics 2`.
- Thêm cột `title_fold` và `body_fold` đã chuẩn hoá dấu:
  - Bỏ toàn bộ dấu thanh và dấu mũ.
  - Chuyển `đ/Đ` thành `d/D`.
  - Không phân biệt hoa/thường.
- Tìm được cả khi gõ **có dấu** hoặc **không dấu**:
  - `di cho` → “Đi chợ”
  - `do dung` → “đồ dùng”
  - `duong pho` → “Đường phố”
- Kết quả trả về kèm snippet và marker tô sáng.
- Kết hợp tìm kiếm với tab, thẻ và kiểu sắp xếp.
- Giới hạn truy vấn 200 ký tự, tối đa 500 kết quả mỗi lần tải (phân trang là mục tiêu tiếp theo).

### Tệp đính kèm

- Tải nhiều tệp một lần bằng nút chọn tệp.
- Kéo–thả tệp vào khu vực đính kèm.
- Dán ảnh trực tiếp từ clipboard.
- Giới hạn **100 MB/tệp**.
- Xem trước ảnh bằng thumbnail nhỏ; video/audio có trình phát; tệp khác hiển thị tên, dung lượng và nút tải.
- Thẻ ghi chú hiển thị tối đa 4 ảnh thumbnail kèm số lượng còn lại.
- Hỗ trợ `Range`/HTTP 206 để tua video/audio.
- Whitelist MIME an toàn cho hiển thị inline; SVG và tệp không an toàn được phục vụ dạng tải xuống (`application/octet-stream` + `nosniff`).
- Xoá tệp, xoá vĩnh viễn ghi chú sẽ dọn tệp tương ứng.

### Hạn chốt và nhắc việc

- Đặt hạn bằng `datetime-local`.
- Badge hạn trên thẻ ghi chú, đổi màu khi quá hạn.
- API `/api/reminders` trả các ghi chú sắp/đã tới hạn và chưa hoàn thành.
- Nút bật thông báo trình duyệt; ứng dụng kiểm tra mỗi 30 giây và khi tab được focus lại.
- Chống nhắc trùng bằng `localStorage`.
- Ghi chú đã xong, đã lưu trữ hoặc trong thùng rác không phát nhắc.

### Xuất, nhập và an toàn dữ liệu

- Xuất **JSON** toàn bộ ghi chú, thẻ, trạng thái xong/ghim/lưu trữ/thùng rác và metadata tệp đính kèm (`schemaVersion = 4`).
- Xuất **Markdown** để đọc/chia sẻ nhanh.
- Nhập JSON tối đa 20 MB:
  - Kiểm tra phiên bản schema.
  - Chống trùng theo `id` hoặc theo cặp `(title, created_at)`.
  - Trả báo cáo `{ added, skipped, failed, errors }`.
- Tự động chuyển ghi chú văn bản thuần từ schema cũ sang HTML an toàn.
- Dữ liệu gốc dùng SQLite WAL, có khoá ngoại và migration tăng dần, không xoá dữ liệu khi nâng cấp.

### Giao diện và trải nghiệm

- Phong cách retro Windows 98: cửa sổ, thanh tiêu đề, status bar, font pixel.
- Giao diện responsive cho desktop và điện thoại.
- Thông báo dạng toast, có hành động hoàn tác/bỏ lưu trữ.
- Phím tắt cho tìm kiếm, tạo mới, lưu và đóng.
- Các nút thao tác có `aria-label`; toast dùng `aria-live`; modal có `role="dialog"` và `aria-modal`.
- Không có hiệu ứng bóng đổ nặng, giữ tinh thần giao diện máy tính cũ.

---

## Công nghệ

- **Bun** — runtime, HTTP server, bundler và test runner.
- **TypeScript** — toàn bộ server, client và shared code.
- **SQLite** (`bun:sqlite`) — lưu trữ, WAL, FTS5, trigger đồng bộ chỉ mục.
- **HTML/CSS/TypeScript thuần** — không framework, không thư viện runtime.
- Kiến trúc server-render + client hydrate từ một khối JSON `#boot`, sau đó gọi API JSON.

Không có dependency runtime trong `package.json`.

---

## Cài đặt và chạy

### Yêu cầu

- [Bun](https://bun.sh/) 1.2 trở lên.
- Windows, macOS hoặc Linux.

### Chạy development

```bash
git clone https://github.com/namlomg/sotay.git
cd sotay
bun install
bun run dev
```

Mở `http://127.0.0.1:3123`.

`bun run dev` chạy server ở chế độ watch và tự build lại client khi sửa file trong `src/client`.

### Chạy bản demo có dữ liệu mẫu

```bash
bun run demo
```

Mở `http://127.0.0.1:3124`.

Lần chạy đầu sẽ seed dữ liệu demo vào `data/demo.db`. Nếu database đã có dữ liệu, demo giữ nguyên.

### Chạy production trên máy

```bash
bun run start
```

Mặc định dùng cổng `3123` và database `data/notes.db`.

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3123` (server), `3124` (demo) | Cổng HTTP |
| `DB_PATH` | `data/notes.db` | Đường dẫn SQLite |

Ví dụ:

```powershell
$env:PORT = "8080"
$env:DB_PATH = "data/ca-nhan.db"
bun run start
```

### Các lệnh có sẵn

| Lệnh | Mô tả |
| --- | --- |
| `bun run dev` | Server watch + rebuild client |
| `bun run dev:server` | Chỉ chạy server watch |
| `bun run start` | Chạy server, tự build client |
| `bun run build` | Build `public/app.js` |
| `bun run seed` | Seed database mặc định |
| `bun run demo` | Seed + chạy demo cổng 3124 |
| `bun test` | Chạy toàn bộ test |
| `bunx tsc --noEmit` | Kiểm tra kiểu TypeScript |

---

## Dữ liệu và sao lưu

### Vị trí dữ liệu

```text
data/
├── notes.db                 # SQLite (WAL)
├── notes.db-wal             # Có thể có khi đang chạy
├── notes.db-shm             # Có thể có khi đang chạy
└── attachments/
    └── notes/
        └── <noteId>/        # Tệp đính kèm theo từng ghi chú
```

Khi dùng `DB_PATH` khác, thư mục tệp đính kèm được đặt cạnh database theo tên database:

```text
<db-dir>/attachments/<db-name>/<noteId>/
```

### Cách sao lưu

1. **Sao lưu đầy đủ (khuyến nghị):** dừng ứng dụng rồi sao chép toàn bộ thư mục `data/`.
2. **Sao lưu nhanh:** dùng nút `JSON` trong sidebar để xuất ghi chú/thẻ/trạng thái.
3. **Sao lưu tệp:** JSON chỉ chứa metadata tệp, không nhúng nội dung tệp. Sao chép thêm thư mục `data/attachments/` nếu cần đầy đủ.

### Khôi phục

- Dừng ứng dụng, thay thế `data/` bằng bản sao lưu, rồi chạy lại.
- Hoặc dùng nút `NHẬP` để nhập tệp JSON đã xuất. Bản nhập chống trùng theo `id` và `(title, created_at)`.

---

## Phím tắt

| Phím | Hành động |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú mới |
| `Ctrl+K` | Focus ô tìm kiếm |
| `Ctrl+S` | Lưu ghi chú đang mở |
| `Ctrl+Enter` | Lưu nhanh ghi chú đang mở |
| `Esc` | Đóng hộp xác nhận hoặc modal soạn thảo |
| `Enter` / `Space` | Mở ghi chú khi thẻ ghi chú đang được focus |

Trên macOS, dùng `Cmd` thay cho `Ctrl`.

---

## API

Tất cả endpoint trả JSON (trừ trang HTML, CSS, JS và tệp đính kèm).

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/` | Trang ứng dụng |
| `GET` | `/api/notes?filter=&sort=&tag=&q=` | Danh sách ghi chú, thẻ và thống kê |
| `POST` | `/api/notes` | Tạo ghi chú |
| `PATCH` | `/api/notes/:id` | Cập nhật ghi chú |
| `DELETE` | `/api/notes/:id` | Chuyển vào thùng rác |
| `POST` | `/api/notes/:id/archive` | Lưu trữ |
| `POST` | `/api/notes/:id/unarchive` | Bỏ lưu trữ |
| `POST` | `/api/notes/:id/restore` | Khôi phục từ thùng rác |
| `DELETE` | `/api/notes/:id/purge` | Xoá vĩnh viễn khỏi thùng rác |
| `POST` | `/api/notes/:id/attachments` | Tải tệp lên (multipart/form-data) |
| `GET` | `/api/attachments/:id` | Tải/xem tệp, hỗ trợ `Range` |
| `DELETE` | `/api/attachments/:id` | Xoá tệp |
| `GET` | `/api/reminders` | Ghi chú có hạn và chưa xong |
| `GET` | `/api/export?format=json` | Xuất JSON |
| `GET` | `/api/export?format=markdown` | Xuất Markdown |
| `POST` | `/api/import` | Nhập JSON |

Giá trị `filter`: `all`, `active`, `done`, `archived`, `trash`.
Giá trị `sort`: `pinned`, `updated`, `created`, `title`.

Ví dụ:

```bash
# Tạo ghi chú
curl -X POST http://127.0.0.1:3123/api/notes \
  -H "content-type: application/json" \
  -d '{"title":"Mua sữa","body":"<p>2 hộp</p>","tags":["việc"]}'

# Tìm không dấu
curl "http://127.0.0.1:3123/api/notes?q=di%20cho"

# Lưu trữ
curl -X POST http://127.0.0.1:3123/api/notes/1/archive
```

---

## Cấu trúc dự án

```text
.
├── src/
│   ├── server.ts            # HTTP server, API, export/import, attachment serving
│   ├── db.ts                # SQLite, migrations, FTS5, CRUD, thống kê
│   ├── build-client.ts      # Bundler Bun cho client
│   ├── client/app.ts        # Logic UI: editor, upload, search, draft, reminders
│   ├── shared/
│   │   ├── types.ts         # Kiểu dùng chung
│   │   ├── render.ts        # Render ghi chú/thẻ phía server
│   │   └── html.ts          # Sanitize, plain text, Markdown
│   └── views/layout.ts      # HTML server-render
├── public/
│   ├── styles.css           # Giao diện retro + responsive
│   └── app.js               # Bundle sinh ra, không sửa tay
├── scripts/
│   ├── dev.ts               # Watch server + client
│   ├── seed.ts              # Dữ liệu mẫu
│   └── demo.ts              # Seed + chạy demo
├── tests/
│   ├── api.test.ts
│   ├── db.test.ts
│   ├── rich.test.ts
│   ├── html.test.ts
│   └── setup.ts
├── docs/screenshots/        # Ảnh dùng trong README
├── plans/                   # Ghi chú thiết kế và lộ trình
├── types/bun.d.ts           # Khai báo kiểu Bun tối thiểu
└── package.json
```

### Migration database

| `user_version` | Thay đổi |
| --- | --- |
| 1 | FTS5 cho tiêu đề/nội dung |
| 2 | Xoá mềm `deleted_at`, index thùng rác |
| 3 | `body_text`, `due_at`, FTS 2 cột, chuyển nội dung cũ sang HTML |
| 4 | `title_fold`, `body_fold`, FTS 4 cột, tìm không dấu |
| 5 | `archived_at`, index lưu trữ |

---

## Kiểm thử

```bash
bun test
bunx tsc --noEmit
bun run build
```

Bộ test hiện có **50 test** bao phủ:

- CRUD ghi chú, thẻ, ghim, xong, sắp xếp.
- Xoá mềm, khôi phục, xoá vĩnh viễn, tự dọn thùng rác.
- Lưu trữ/bỏ lưu trữ và thống kê.
- Tìm kiếm có dấu/không dấu, snippet, ký tự đặc biệt.
- Sanitize HTML và chuyển đổi rich text.
- Hạn chốt và API nhắc việc.
- Tải/xem/tải xuống/xoá tệp đính kèm, `Range`.
- Xuất/nhập JSON, Markdown, chống trùng, giữ trạng thái lưu trữ/thùng rác.

---

## Bảo mật và giới hạn

### Đã có

- Server mặc định chỉ lắng nghe trên localhost.
- Sanitize HTML bằng allowlist trước khi lưu và hiển thị.
- Escape nội dung khi render danh sách.
- Giới hạn kích thước nội dung, số ký tự tìm kiếm và kích thước tệp.
- Whitelist MIME cho hiển thị inline; chặn SVG inline; `X-Content-Type-Options: nosniff`.
- Tên tệp lưu trên đĩa được tạo ngẫu nhiên, không dùng trực tiếp tên người dùng.
- Khoá ngoại và cascade khi xoá ghi chú/tệp.

### Chưa có

- Không có đăng nhập hay mã hoá database; **không nên mở cổng ra Internet**.
- Chưa có CSP và rate limit.
- Focus trap đầy đủ cho modal và một số cải thiện ARIA vẫn đang trong lộ trình.
- Chưa có đồng bộ nhiều thiết bị.
- Danh sách giới hạn 500 ghi chú/lần tải; chưa có nút “Tải thêm”.
- Thông báo nhắc việc cần tab đang mở và quyền Notification của trình duyệt.
- Font đang tải từ Google Fonts; khi offline trình duyệt sẽ dùng font fallback.

---

## Lộ trình

- [x] Xoá mềm, thùng rác, hoàn tác, tự dọn 30 ngày.
- [x] Tìm kiếm tiếng Việt không dấu với FTS5.
- [x] Rich text, tệp đính kèm, hạn chốt và nhắc việc.
- [x] Bản nháp cục bộ và thử lưu lại khi có mạng.
- [x] Sắp xếp danh sách.
- [x] Lưu trữ và tab LƯU TRỮ.
- [x] Xuất/nhập JSON và Markdown.
- [ ] Checklist trong ghi chú.
- [ ] Phân trang “Tải thêm” cho hơn 500 ghi chú.
- [ ] Focus trap, ARIA đầy đủ, chuẩn hoá thẻ.
- [ ] CSP, rate limit, tự host font.
- [ ] PWA/offline đầy đủ và cài lên màn hình chính.
- [ ] Mã hoá database bằng mật khẩu.
- [ ] Đồng bộ nhiều thiết bị (tuỳ chọn).

---

## Ghi chú phát triển

- Không sửa trực tiếp `public/app.js`; chạy `bun run build` hoặc dùng `bun run dev`.
- Client dùng chung kiểu và hàm render với server để tránh lệch hành vi.
- Mọi thay đổi schema phải thêm migration mới và tăng `PRAGMA user_version`; không sửa migration cũ.
- Trước khi commit, chạy:

```bash
bunx tsc --noEmit
bun test
bun run build
```

Nếu bạn muốn đóng góp, hãy mở issue mô tả rõ hành vi mong đợi và kèm ảnh chụp màn hình nếu là thay đổi giao diện.

---

## Giấy phép

Dự án phát hành theo [Apache License 2.0](LICENSE).
