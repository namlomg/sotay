# Sổ Tay — GHI CHÚ RETRO

Ứng dụng ghi chú **local-first** chạy bằng Bun + SQLite, giao diện retro kiểu Windows 98. Dữ liệu nằm hoàn toàn trên máy bạn: không tài khoản, không cloud, không phụ thuộc dịch vụ ngoài.

[![Bun](https://img.shields.io/badge/Bun-1.x-black?logo=bun)](https://bun.sh/)
[![SQLite](https://img.shields.io/badge/SQLite-FTS5-003B57?logo=sqlite)](https://www.sqlite.org/fts5.html)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](#công-nghệ)
[![Local first](https://img.shields.io/badge/local--first-offline--ready-2f6f4e)](#dữ-liệu-và-sao-lưu)
[![Tests](https://img.shields.io/badge/tests-60%20passing-brightgreen)](#kiểm-thử)

Repo: [github.com/namlomg/sotay](https://github.com/namlomg/sotay)

---

## Mục lục

- [Ảnh chụp màn hình](#ảnh-chụp-màn-hình)
- [Tính năng](#tính-năng)
- [Công nghệ](#công-nghệ)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [CLI](#cli)
- [PWA và chia sẻ từ điện thoại](#pwa-và-chia-sẻ-từ-điện-thoại)
- [Khoá ghi chú](#khoá-ghi-chú)
- [OCR và chép lời](#ocr-và-chép-lời)
- [Plugin](#plugin)
- [Dữ liệu và sao lưu](#dữ-liệu-và-sao-lưu)
- [Phím tắt](#phím-tắt)
- [API](#api)
- [Cấu trúc dự án](#cấu-trúc-dự-án)
- [Kiểm thử](#kiểm-thử)
- [Bảo mật và giới hạn](#bảo-mật-và-giới-hạn)
- [Lộ trình](#lộ-trình)

---

## Ảnh chụp màn hình

Các ảnh dưới được chụp từ dữ liệu demo của chính ứng dụng.

### Tổng quan

![Tổng quan giao diện](docs/screenshots/01-desktop.png)

### Soạn thảo rich text

![Trình soạn thảo rich text](docs/screenshots/02-editor.png)

### Tệp đính kèm, hạn chót và thẻ

![Tệp đính kèm và hạn chót](docs/screenshots/03-editor-attachments.png)

### Command Palette

![Command Palette](docs/screenshots/08-palette.png)

### Lịch sử phiên bản

![Lịch sử phiên bản](docs/screenshots/09-history.png)

### Bảng việc

![Bảng việc](docs/screenshots/10-board.png)

### Lưu trữ và thùng rác

![Tab lưu trữ](docs/screenshots/04-archive.png)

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
- Trình soạn thảo **WYSIWYG**: đậm/nghiêng/gạch chân/gạch ngang, cỡ chữ, H2/H3, trích dẫn, danh sách, checklist, xoá định dạng.
- Dán văn bản được chuyển thành nội dung sạch; dán ảnh từ clipboard được tải lên thành tệp đính kèm.
- Tự động lưu sau khi ngừng gõ, có trạng thái `ĐANG SỬA / ĐÃ LƯU / LƯU LỖI`.
- Nút **LƯU** ghi thay đổi và đóng modal; `Ctrl+S` lưu nhanh.
- **Bản nháp cục bộ** trong `localStorage`; mở lại ghi chú sẽ có nút khôi phục nháp nếu nháp mới hơn dữ liệu server.
- Nội dung HTML được **sanitize** ở server trước khi lưu và trước khi hiển thị lại.

### Tổ chức ghi chú

- Các tab: **TẤT CẢ**, **ĐANG LÀM**, **XONG**, **LƯU TRỮ**, **THÙNG RÁC**.
- Ghim ghi chú, đánh dấu xong, lưu trữ, xoá mềm; hoàn tác xoá trong 10 giây; tự dọn thùng rác sau 30 ngày.
- Tối đa 8 thẻ/ghi chú; thẻ trùng hoa/thường được gộp.
- Sắp xếp: ghim trước, mới cập nhật, mới tạo, tên A-Z.
- Thống kê nhanh: tổng, đang làm, xong, lưu trữ, thùng rác.

### Tìm kiếm tiếng Việt

- SQLite **FTS5** với `unicode61 remove_diacritics 2`.
- Chuẩn hoá dấu thanh, dấu mũ, `đ/Đ` và hoa/thường.
- Tìm được cả khi gõ có dấu hoặc không dấu.
- Kết quả trả về kèm snippet và marker tô sáng.
- Toán hạng tìm kiếm: `tag:`, `is:active`, `is:done`, `is:pinned`, `due:overdue`, `due:today`, `due:week`, `due:none`.

### Command Palette

- Mở bằng `Ctrl+K` hoặc nút **LỆNH NHANH**.
- Tìm ghi chú, tạo nhanh ghi chú, chuyển tab, mở nhật ký/ôn tập/bảng việc.
- Cú pháp nhanh: `#thẻ`, `@hôm nay`, `@mai`, `@YYYY-MM-DD`, `!ghim`, `>lệnh`.
- `Ctrl+Enter` tạo ghi chú ngay từ palette.

### Time Machine — lịch sử phiên bản

- Bảng `note_versions` lưu snapshot khi tạo/sửa.
- Tự chụp tối đa mỗi 5 phút, giữ 100 bản gần nhất.
- Xem diff tiêu đề/nội dung và khôi phục bất kỳ phiên bản nào.
- Khôi phục tạo snapshot của bản hiện tại trước khi ghi đè.

### Wiki links và backlinks

- Viết `[[Tên ghi chú]]` trong nội dung để tạo liên kết.
- Panel **LIÊN KẾT** hiển thị liên kết đi và backlinks.
- Bấm liên kết để mở ghi chú đích; liên kết chưa tồn tại được hiển thị khác màu.

### Inbox — nhập file tự động

- Theo dõi thư mục `data/inbox` (hoặc cạnh database đang dùng).
- Tự nhập `.md`, `.txt`, ảnh và audio.
- Tệp đã xử lý được chuyển vào `data/inbox/processed`.
- Giới hạn 100 MB/tệp.

### Thư mục thông minh

- Lưu bộ lọc hiện tại thành thư mục thông minh trong `localStorage`.
- Mặc định: **Việc tuần này**, **Ghim**, **Quá hạn**.
- Thêm/xoá thư mục, áp dụng bằng một bấm.

### Nhật ký và ôn tập

- **HÔM NAY** tạo hoặc mở ghi chú `Nhật ký DD/MM/YYYY` với thẻ `nhật ký`.
- **ÔN TẬP** gợi ý các ghi chú cũ hơn 7 ngày; mở và đánh dấu đã ôn tập.
- Ghi chú ôn tập được cập nhật thời gian để không xuất hiện lại ngay.

### Checklist và bảng việc

- Chèn checklist bằng nút `[ ]` trong thanh công cụ.
- Bảng việc gom mọi checklist từ ghi chú đang hoạt động.
- Kéo-thả giữa cột **CÒN LÀM** và **XONG**, hoặc bấm để đổi trạng thái.
- API riêng cho task: `/api/tasks`, `/api/notes/:id/tasks/:index`.

### PWA, Share Target và offline queue

- `manifest.webmanifest` + service worker cache shell.
- Cài lên màn hình chính trên Chrome/Edge/Android.
- **Share Target**: chia sẻ văn bản/URL/tệp từ điện thoại vào `/share`, ứng dụng tạo ghi chú và lưu tệp.
- **Offline outbox**: thay đổi khi mất mạng được xếp hàng trong `localStorage`, tự gửi lại khi có mạng.
- Bản nháp editor vẫn được giữ khi offline.

### CLI

Lệnh `sotay` dùng chung database:

```bash
bun run cli add "Mua sữa #việc @tomorrow"
bun run cli search "mua sua"
bun run cli today
bun run cli tasks
```

Sau khi cài package có thể gọi trực tiếp `sotay ...` qua `bin`.

### OCR và chép lời offline

- Ảnh có nút **OCR**; audio có nút **NGHE** trong phần tệp đính kèm.
- OCR dùng `tesseract` với `vie+eng`, fallback `eng`.
- Chép lời dùng `whisper` model `base`.
- Kết quả được chèn vào ghi chú và tự lưu.
- Nếu chưa cài binary, API trả lỗi 501 kèm hướng dẫn; không gọi cloud.

### Plugin

- Thả file `.ts`/`.js` vào thư mục `plugins/`.
- Hook: `onStartup`, `onNoteSaved`, `onNoteDeleted`.
- Lỗi plugin được ghi vào `GET /api/plugins`, không làm sập server.
- Xem mẫu trong [`plugins/README.md`](plugins/README.md).

### Khoá ghi chú

- Bật nút **KHOÁ** trong editor để mã hoá tiêu đề và nội dung.
- Mã hoá AES-256-GCM, khoá dẫn xuất từ biến môi trường `SOTAY_VAULT_KEY`.
- Dữ liệu mã hoá nằm trong SQLite; ghi chú khoá không tham gia FTS.
- Bản lịch sử phiên bản cũng được mã hoá.
- **Phải giữ nguyên `SOTAY_VAULT_KEY`**; mất khoá sẽ không mở được ghi chú.

---

## Công nghệ

- **Bun** — runtime, HTTP server, bundler, test runner.
- **TypeScript** — toàn bộ server, client và shared code.
- **SQLite** (`bun:sqlite`) — WAL, FTS5, trigger đồng bộ chỉ mục, migration tăng dần.
- **HTML/CSS/TypeScript thuần** — không framework, không thư viện runtime.

Kiến trúc server-render + client hydrate từ khối JSON `#boot`, sau đó gọi API JSON. Không có dependency runtime trong `package.json`.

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

### Chạy bản demo

```bash
bun run demo
```

Mở `http://127.0.0.1:3124`. Lần chạy đầu seed dữ liệu mẫu vào `data/demo.db`.

### Chạy production trên máy

```bash
bun run start
```

Mặc định cổng `3123`, database `data/notes.db`.

### Biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3123` (demo `3124`) | Cổng HTTP |
| `DB_PATH` | `data/notes.db` | Đường dẫn SQLite |
| `SOTAY_VAULT_KEY` | *(trống)* | Bật khoá ghi chú; giữ bí mật và cố định |

Ví dụ:

```powershell
$env:PORT = "8080"
$env:DB_PATH = "data/ca-nhan.db"
$env:SOTAY_VAULT_KEY = "một-câu-khoá-dài-và-bí-mật"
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
| `bun run cli` | Chạy CLI |
| `bun test` | Chạy toàn bộ test |
| `bunx tsc --noEmit` | Kiểm tra kiểu TypeScript |

---

## CLI

CLI thao tác trực tiếp trên database, phù hợp để thêm việc nhanh hoặc script hoá.

```bash
bun run cli add "Gọi mẹ #gia-đình @today"
bun run cli search "gọi mẹ"
bun run cli today
bun run cli tasks
```

Cú pháp trong `add`:

- `#thẻ` — gắn thẻ.
- `@today`, `@tomorrow`, `@YYYY-MM-DD`, `@HH:mm` — đặt hạn.
- Phần còn lại trở thành tiêu đề.

Đặt `DB_PATH` giống server nếu dùng database khác.

---

## PWA và chia sẻ từ điện thoại

1. Chạy server trên máy tính trong cùng mạng LAN hoặc dùng HTTPS.
2. Mở ứng dụng bằng Chrome/Edge trên điện thoại.
3. Chọn **Cài đặt / Thêm vào màn hình chính**.
4. Chia sẻ văn bản, URL hoặc tệp từ ứng dụng khác và chọn **Sổ Tay**.

Service worker cache shell để mở giao diện khi offline. API và thao tác ghi vẫn cần server; thay đổi phát sinh khi offline được xếp vào outbox và gửi lại khi có mạng.

> Share Target cần secure context (`https://` hoặc `localhost`). Một số trình duyệt iOS không hỗ trợ Share Target theo chuẩn web manifest.

---

## Khoá ghi chú

Đặt `SOTAY_VAULT_KEY` trước khi khởi động:

```powershell
$env:SOTAY_VAULT_KEY = "câu-khoá-dài-bí-mật"
bun run start
```

Sau đó mở ghi chú, bật **KHOÁ**, lưu. Tiêu đề và nội dung được mã hoá AES-256-GCM trước khi ghi vào SQLite; bản trong `note_versions` cũng được mã hoá.

Lưu ý:

- Không có chức năng khôi phục khoá. Sao lưu `SOTAY_VAULT_KEY` tách khỏi database.
- Ghi chú khoá không xuất hiện trong tìm kiếm FTS.
- Tệp đính kèm hiện **chưa được mã hoá**.
- Nếu mở database mà thiếu/sai khoá, ghi chú hiển thị trạng thái `[KHOÁ]` thay vì làm sập ứng dụng.

---

## OCR và chép lời

Cài công cụ local:

```powershell
# Ví dụ với Windows + winget
winget install UB-Mannheim.TesseractOCR
pip install -U openai-whisper
```

Sau đó thêm ảnh/audio vào ghi chú và bấm **OCR** hoặc **NGHE**. Ứng dụng không gửi dữ liệu ra ngoài.

- OCR: `tesseract <file> stdout -l vie+eng` (fallback `eng`).
- Chép lời: `whisper <file> --model base --output_format txt`.

---

## Plugin

Tạo `plugins/ví-dụ.ts`:

```ts
import type { Plugin } from "../src/plugins.ts";

export default {
  name: "ví-dụ",
  onNoteSaved(note) {
    console.log("Đã lưu", note.id, note.title);
  },
  onNoteDeleted(id) {
    console.log("Đã xoá vĩnh viễn", id);
  },
} satisfies Plugin;
```

Khởi động lại server để nạp plugin. File bắt đầu bằng `_` bị bỏ qua. Xem thêm [`plugins/README.md`](plugins/README.md).

---

## Dữ liệu và sao lưu

### Vị trí dữ liệu

```text
data/
├── notes.db                 # SQLite (WAL)
├── notes.db-wal             # Có thể có khi đang chạy
├── notes.db-shm             # Có thể có khi đang chạy
├── inbox/                   # File chờ nhập
│   └── processed/           # File đã nhập
└── attachments/
    └── notes/
        └── <noteId>/        # Tệp đính kèm theo ghi chú
```

Khi dùng `DB_PATH` khác, thư mục tệp đính kèm nằm cạnh database:

```text
<db-dir>/attachments/<db-name>/<noteId>/
```

### Cách sao lưu

1. **Sao lưu đầy đủ (khuyến nghị):** dừng ứng dụng rồi sao chép toàn bộ thư mục `data/` (và `SOTAY_VAULT_KEY` nếu dùng khoá).
2. **Sao lưu nhanh:** dùng nút `JSON` trong sidebar để xuất ghi chú/thẻ/trạng thái.
3. JSON chỉ chứa metadata tệp, không nhúng nội dung tệp; sao chép thêm `data/attachments/` nếu cần đầy đủ.

### Khôi phục

- Dừng ứng dụng, thay thế `data/` bằng bản sao lưu, rồi chạy lại.
- Hoặc dùng nút `NHẬP` để nhập JSON đã xuất. Bản nhập chống trùng theo `id` và `(title, created_at)`.

---

## Phím tắt

| Phím | Hành động |
| --- | --- |
| `Ctrl+N` | Tạo ghi chú mới |
| `Ctrl+K` | Mở Command Palette |
| `Ctrl+S` | Lưu ghi chú đang mở |
| `Ctrl+Enter` | Lưu nhanh ghi chú đang mở |
| `Esc` | Đóng hộp xác nhận/modal |
| `Enter` / `Space` | Mở ghi chú khi thẻ ghi chú đang focus |

Trên macOS, dùng `Cmd` thay cho `Ctrl`.

---

## API

Tất cả endpoint trả JSON (trừ trang HTML, CSS, JS và tệp đính kèm).

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| `GET` | `/` | Trang ứng dụng |
| `GET` | `/api/notes?filter=&sort=&tag=&q=` | Danh sách ghi chú, thẻ và thống kê |
| `POST` | `/api/notes` | Tạo ghi chú; hỗ trợ `vault` |
| `GET` | `/api/notes/:id` | Chi tiết ghi chú |
| `PATCH` | `/api/notes/:id` | Cập nhật ghi chú; bật/tắt `vault` |
| `DELETE` | `/api/notes/:id` | Chuyển vào thùng rác |
| `POST` | `/api/notes/:id/archive` | Lưu trữ |
| `POST` | `/api/notes/:id/unarchive` | Bỏ lưu trữ |
| `POST` | `/api/notes/:id/restore` | Khôi phục từ thùng rác |
| `DELETE` | `/api/notes/:id/purge` | Xoá vĩnh viễn |
| `GET` | `/api/notes/:id/versions` | Lịch sử phiên bản |
| `POST` | `/api/notes/:id/versions/:versionId/restore` | Khôi phục phiên bản |
| `GET` | `/api/notes/:id/links` | Liên kết đi và backlinks |
| `GET` | `/api/tasks` | Danh sách checklist |
| `POST` | `/api/notes/:id/tasks/:index` | Đổi trạng thái checklist |
| `POST` | `/api/daily` | Mở/tạo nhật ký hôm nay |
| `GET` | `/api/review` | Ghi chú cần ôn tập |
| `POST` | `/api/notes/:id/review` | Đánh dấu đã ôn tập |
| `POST` | `/api/notes/:id/attachments` | Tải tệp lên (multipart) |
| `GET` | `/api/attachments/:id` | Tải/xem tệp, hỗ trợ `Range` |
| `DELETE` | `/api/attachments/:id` | Xoá tệp |
| `POST` | `/api/attachments/:id/ocr` | OCR ảnh local |
| `POST` | `/api/attachments/:id/transcribe` | Chép lời audio local |
| `GET` | `/api/reminders` | Ghi chú có hạn và chưa xong |
| `GET` | `/api/export?format=json` | Xuất JSON |
| `GET` | `/api/export?format=markdown` | Xuất Markdown |
| `POST` | `/api/import` | Nhập JSON |
| `GET` | `/api/vault` | Trạng thái khoá |
| `GET` | `/api/plugins` | Plugin đã nạp và lỗi |
| `GET` | `/manifest.webmanifest` | PWA manifest |
| `GET` | `/sw.js` | Service worker |
| `POST` | `/share` | PWA Share Target |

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

# Tạo ghi chú khoá
curl -X POST http://127.0.0.1:3123/api/notes \
  -H "content-type: application/json" \
  -d '{"title":"Bí mật","body":"<p>...</p>","vault":true}'
```

---

## Cấu trúc dự án

```text
.
├── src/
│   ├── server.ts            # HTTP server, API, export/import, share, media
│   ├── db.ts                # SQLite, migrations, FTS5, CRUD, vault, tasks
│   ├── vault.ts             # Mã hoá AES-256-GCM
│   ├── plugins.ts           # Nạp plugin và hook
│   ├── inbox.ts             # Watcher nhập file
│   ├── build-client.ts      # Bundler Bun cho client
│   ├── client/app.ts        # UI: editor, palette, history, board, offline
│   ├── shared/
│   │   ├── types.ts         # Kiểu dùng chung
│   │   ├── render.ts        # Render ghi chú/thẻ phía server
│   │   └── html.ts          # Sanitize, plain text, Markdown
│   └── views/layout.ts      # HTML server-render
├── public/
│   ├── styles.css           # Giao diện retro + responsive
│   ├── app.js               # Bundle sinh ra, không sửa tay
│   ├── manifest.webmanifest
│   ├── icon.svg
│   └── sw.js
├── plugins/                 # Plugin cục bộ
├── scripts/
│   ├── dev.ts               # Watch server + client
│   ├── seed.ts              # Dữ liệu mẫu
│   ├── demo.ts              # Seed + chạy demo
│   └── cli.ts               # CLI
├── tests/
│   ├── api.test.ts
│   ├── db.test.ts
│   ├── features.test.ts
│   ├── rich.test.ts
│   ├── html.test.ts
│   └── setup.ts
├── docs/screenshots/        # Ảnh dùng trong README
├── types/bun.d.ts           # Khai báo kiểu Bun tối thiểu
├── package.json
└── README.md
```

### Migration database

| `user_version` | Thay đổi |
| --- | --- |
| 1 | FTS5 cho tiêu đề/nội dung |
| 2 | Xoá mềm `deleted_at`, index thùng rác |
| 3 | `body_text`, `due_at`, FTS 2 cột, chuyển nội dung cũ sang HTML |
| 4 | `title_fold`, `body_fold`, FTS 4 cột, tìm không dấu |
| 5 | `archived_at`, index lưu trữ |
| 6 | `note_versions` cho Time Machine |
| 7 | `note_links` cho wiki links/backlinks |
| 8 | `vault` cho ghi chú và phiên bản |

---

## Kiểm thử

```bash
bun test
bunx tsc --noEmit
bun run build
```

Bộ test hiện có **60 test** bao phủ:

- CRUD ghi chú, thẻ, ghim, xong, sắp xếp.
- Xoá mềm, khôi phục, xoá vĩnh viễn, tự dọn thùng rác.
- Lưu trữ/bỏ lưu trữ và thống kê.
- Tìm kiếm có dấu/không dấu, snippet, ký tự đặc biệt, toán hạng.
- Sanitize HTML và chuyển đổi rich text.
- Hạn chót và API nhắc việc.
- Tải/xem/tải xuống/xoá tệp, `Range`.
- Xuất/nhập JSON, Markdown, chống trùng, giữ trạng thái.
- Lịch sử phiên bản và khôi phục.
- Wiki links/backlinks.
- Checklist và bảng việc.
- Nhật ký trong ngày.
- Khoá ghi chú: đọc/ghi, mã hoá trong DB, phiên bản.
- PWA Share Target và các endpoint manifest/service worker/vault/plugin.

---

## Bảo mật và giới hạn

### Đã có

- Server mặc định chỉ lắng nghe trên localhost.
- Sanitize HTML bằng allowlist trước khi lưu và hiển thị.
- Escape nội dung khi render danh sách.
- Giới hạn kích thước nội dung, số ký tự tìm kiếm và kích thước tệp.
- Whitelist MIME cho hiển thị inline; chặn SVG inline; `X-Content-Type-Options: nosniff`.
- Tên tệp lưu trên đĩa được tạo ngẫu nhiên.
- Khoá ngoại và cascade khi xoá ghi chú/tệp.
- Ghi chú khoá dùng AES-256-GCM; khoá không lưu trong database.
- Plugin chỉ chạy local, lỗi được cô lập.

### Chưa có

- Không có đăng nhập hay mã hoá toàn bộ database; **không nên mở cổng ra Internet**.
- Tệp đính kèm của ghi chú khoá chưa được mã hoá.
- Chưa có CSP và rate limit.
- Focus trap đầy đủ cho modal và một số cải thiện ARIA vẫn đang trong lộ trình.
- Chưa có đồng bộ nhiều thiết bị.
- Danh sách giới hạn 500 ghi chú/lần tải; chưa có nút “Tải thêm”.
- Thông báo nhắc việc cần tab đang mở và quyền Notification của trình duyệt.
- Font đang tải từ Google Fonts; khi offline trình duyệt dùng font fallback.

---

## Lộ trình

- [x] Xoá mềm, thùng rác, hoàn tác, tự dọn 30 ngày.
- [x] Tìm kiếm tiếng Việt không dấu với FTS5.
- [x] Rich text, tệp đính kèm, hạn chót và nhắc việc.
- [x] Bản nháp cục bộ và thử lưu lại khi có mạng.
- [x] Sắp xếp, lưu trữ, xuất/nhập.
- [x] Command Palette và toán hạng tìm kiếm.
- [x] Time Machine.
- [x] Wiki links/backlinks.
- [x] Inbox tự động.
- [x] Thư mục thông minh.
- [x] Nhật ký và ôn tập.
- [x] Checklist và bảng việc.
- [x] PWA, Share Target và offline outbox.
- [x] CLI.
- [x] OCR/voice optional.
- [x] Plugin system.
- [x] Khoá ghi chú field-level.
- [ ] Phân trang “Tải thêm” cho hơn 500 ghi chú.
- [ ] Focus trap, ARIA đầy đủ, chuẩn hoá thẻ.
- [ ] CSP, rate limit, tự host font.
- [ ] Mã hoá tệp đính kèm.
- [ ] Đồng bộ nhiều thiết bị (tuỳ chọn).

---

## Ghi chú phát triển

- Không sửa trực tiếp `public/app.js`; chạy `bun run build` hoặc dùng `bun run dev`.
- Client dùng chung kiểu và hàm render với server để tránh lệch hành vi.
- Mỗi thay đổi schema phải thêm migration mới và tăng `PRAGMA user_version`; không sửa migration cũ.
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
