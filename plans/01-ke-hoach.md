# 01 — Kế hoạch

Cập nhật: 2026-10-27

## Mục tiêu

App ghi chú web, giao diện Retro-OS theo styleguide trong ảnh, chạy cục bộ, tiếng Việt 100%, viết tay toàn bộ, không thư viện.

## Phạm vi v1

- Ghi chú: tiêu đề, nội dung, thẻ, đánh dấu xong, ghim.
- Tìm kiếm full-text FTS5, lọc theo tab và thẻ.
- Tự lưu, modal xoá, toast, phím tắt.
- Chạy local, một người dùng, không đăng nhập.

## Ngoài phạm vi v1

Đồng bộ đa thiết bị, tài khoản, cộng tác, đính kèm tệp, nhắc hẹn.

## Quyết định đã chốt

| Hạng mục | Chốt | Lý do |
| --- | --- | --- |
| Ngôn ngữ | TypeScript strict | An toàn kiểu, không cần build server |
| Runtime | Bun 1.4 | `Bun.serve`, `bun:sqlite`, `Bun.build`, TS native |
| DB | SQLite WAL + FTS5 | Nhanh nhất cho local 1 người, không cần server DB |
| Truy cập DB | SQL viết tay (`bun:sqlite`) | Không ORM, kiểm soát index/FTS |
| UI | HTML + CSS + DOM thuần | Không framework, không Tailwind |
| Font | VT323 + IBM Plex Mono | Có glyph tiếng Việt (Press Start 2P không có) |
| Ngôn ngữ UI | Tiếng Việt 100% | Yêu cầu |
| Dependency | 0 gói | Yêu cầu |

## Các pha

| Pha | Nội dung | Trạng thái |
| --- | --- | --- |
| 1 | Khung server, router, build client | XONG |
| 2 | Schema + FTS5 + API CRUD | XONG |
| 3 | Giao diện retro: window, tab, note, modal, toast | XONG |
| 4 | Việt hoá 100% + font có dấu | XONG |
| 5 | Kiểm tra thực tế: API, dấu tiếng Việt, responsive | ĐANG LÀM |
| 6 | Bổ sung tính năng thiếu (xem 02) | CHỜ |
| 7 | PWA + đóng gói, README chạy máy khác | CHỜ |

## Rủi ro đã biết

> Kế hoạch xử lý chi tiết: [05-ke-hoach-rui-ro-va-tinh-nang.md](05-ke-hoach-rui-ro-va-tinh-nang.md)

- Google Fonts cần mạng; offline sẽ fallback sang monospace.
- FTS5 `remove_diacritics 2` không gộp `đ/Đ` — tìm " dung" không khớp "dùng".
- Chưa có test tự động.
- Xoá là xoá thật, chưa có thùng rác/hoàn tác.
