# 06 — Tính năng nổi bật (khác biệt hoá)

Cập nhật: 2026-10-27 · Trạng thái: **CHỜ CHỌN**

Tiêu chí: tạo khác biệt rõ so với app ghi chú thường, tận dụng thế mạnh retro + local-first + 0 dependency. Không chọn tính năng chỉ để "cho đủ bộ".

## 1. Danh sách ứng viên

| Mã | Tính năng | Vì sao nổi bật | Công | Sprint | Quyết định |
| --- | --- | --- | --- | --- | --- |
| N1 | **Ô tìm kiếm thành dòng lệnh** (`tag:`, `is:`, `after:`, `has:`, `sort:`, `-từ`) | Đúng chữ "Type command" trong styleguide; lọc mạnh hơn tab, không cần UI rườm | M | 3 | **Đề xuất** |
| N2 | **Chuyển nhanh Ctrl+P** (gõ tên là nhảy tới ghi chú) | Cảm giác terminal, dùng bàn phím 100%, rất nhanh | S | 3 | **Đề xuất** |
| N3 | **Vault Markdown** — mỗi ghi chú là 1 file `.md` trong thư mục bạn chọn, SQLite chỉ là index | Sync miễn phí qua OneDrive/Dropbox có sẵn, dữ liệu không bị khoá trong DB | L | 5 | **Đề xuất** |
| N4 | **Lịch sử phiên bản + diff** (50 bản/ghi chú, xem thay đổi) | Cứu khi sửa đè; hiếm app ghi chú nhẹ có | M | 4 | **Đề xuất** |
| N5 | **Liên kết `[[ghi chú]]` + backlink + ghi chú liên quan** | Biến ghi chú rời thành mạng kiến thức, bản sắc riêng | M | 4 | Cân nhắc |
| N6 | **Ghi chú hằng ngày + heatmap** | Thói quen viết mỗi ngày, nhìn tiến độ | S | 4 | Cân nhắc |
| N7 | **Khoá ghi chú bằng mật khẩu** (Web Crypto AES-GCM, DB chỉ chứa ciphertext) | Riêng tư thật, không cần server, không thư viện | L | 5 | Cân nhắc |
| N8 | **Chế độ tập trung + phím kiểu Vim** (`j/k`, `/`, `gg`, `yy`) | Cảm giác retro/terminal, cực nhanh cho người quen phím | S | 4 | Nên làm |
| N9 | **Bảng điều khiển**: tổng, streak, heatmap, thẻ nóng | Tạo cảm giác "hệ điều hành", không chỉ danh sách | S | 4 | Nên làm |
| N10 | **Xuất 1 file HTML tự chứa** (mở bằng trình duyệt nào cũng được) | Chia sẻ ghi chú không cần cài gì, giữ đúng giao diện retro | S | 5 | Cân nhắc |
| N11 | **Nhập từ Google Keep / Apple Notes** (Takeout) | Giảm rào cản chuyển sang app mới | M | 5 | Cân nhắc |
| N12 | **Đa vault** (công việc / cá nhân, chuyển trong UI) | Một app nhiều không gian, vẫn local | M | 5 | Cân nhắc |
| N13 | **Sao lưu tự động xoay vòng** (5 bản, mỗi ngày, 1 click khôi phục) | An toàn dữ liệu ở mức "không phải nghĩ" | S | 1 | **Nên làm sớm** |
| N14 | **Time capsule** — ghi chú tự mở khoá sau ngày | Ý tưởng vui, đúng chất retro | S | 6 | Để sau |
| N15 | **Âm thanh bàn phím cơ + CRT tắt/mở** | Bản sắc retro | S | 4 | Nên làm (tuỳ chọn) |
| N16 | **Tìm trong thùng rác + khôi phục hàng loạt** | Hoàn thiện R2 | S | 1 | Nên làm |

Bị loại có lý do: AI tóm tắt, cộng tác thời gian thực, graph view, plugin, đồng bộ cloud mặc định — phá ràng buộc 0 dependency/local-first và không cần cho v1.

## 2. Bốn "signature feature" đề xuất

### N1 — Dòng lệnh tìm kiếm

```
tag:công-việc is:active after:2026-10-01 sort:updated -nháp
```

- Cú pháp: `tag:`, `is:active|done|pinned|trash`, `after:`/`before:` (YYYY-MM-DD), `has:check|link`, `sort:updated|created|title`, `-từ` (loại trừ), `"cụm từ"`.
- Parse ở client + server dùng chung một hàm trong `shared/query.ts`.
- Hiện gợi ý lệnh ngay dưới ô tìm kiếm (dropdown retro, không che nội dung).
- Lưu bộ lọc thành "Tìm kiếm đã lưu" (smart folder) ở sidebar.
- Vì sao đáng: biến ô nhập đơn giản thành công cụ mạnh, khớp 100% styleguide, không tốn thêm màn hình.

### N2 — Chuyển nhanh Ctrl+P

- Overlay gõ tên, xếp hạng theo: khớp đầu tên > khớp giữa > cập nhật gần.
- Enter mở, Ctrl+Enter mở cửa sổ mới (sau này), Esc đóng.
- Vì sao đáng: hành vi "power user" với chi phí rất thấp, tăng tốc dùng hằng ngày.

### N3 — Vault Markdown (sync không cần server)

- Chọn thư mục vault (ví dụ `Desktop\IT\notes-vault` đang nằm trong OneDrive).
- Mỗi ghi chú: `<id>-<slug>.md` + front-matter `title`, `tags`, `created`, `updated`, `done`.
- SQLite là index; file là nguồn sự thật khi bật chế độ vault.
- `fs.watch` (built-in) phát hiện file đổi → cập nhật index; xoá file → vào thùng rác.
- Xung đột: nếu cả hai phía đổi, giữ bản mới hơn theo `updated`, lưu bản còn lại thành `.conflict.md`.
- Vì sao đáng: có sync đa máy **miễn phí** qua OneDrive sẵn có, không server, không tài khoản; dữ liệu luôn đọc được bằng Notepad.

### N4 — Lịch sử phiên bản

- Bảng `note_revisions (id, note_id, title, body, tags, created_at)`; chỉ lưu khi nội dung đổi và cách bản trước ≥ 30 giây.
- Giữ 50 bản/ghi chú, dọn bản cũ tự động.
- UI: nút "LỊCH SỬ" trong editor → danh sách mốc thời gian → xem diff (thêm/xoá theo dòng) → "Khôi phục".
- Vì sao đáng: bảo hiểm cho autosave; tính năng ít app nhẹ có.

## 3. Xếp vào lộ trình

| Sprint | Thêm |
| --- | --- |
| 1 | N13 sao lưu xoay vòng, N16 tìm trong thùng rác |
| 3 | N1 dòng lệnh, N2 chuyển nhanh |
| 4 | N4 lịch sử, N8 phím Vim/tập trung, N9 dashboard, N15 CRT/âm thanh |
| 5 | N3 vault Markdown, N7 khoá ghi chú, N10 xuất HTML, N11 nhập Keep, N12 đa vault |
| 6 | N5 backlink, N6 ghi chú hằng ngày, N14 time capsule |

## 4. Cần bạn chọn

1. Có làm **N3 Vault Markdown** không? (đây là tính năng khác biệt lớn nhất nhưng công L, ảnh hưởng cách lưu dữ liệu)
2. Có làm **N1 dòng lệnh** + **N2 Ctrl+P** ở Sprint 3 không?
3. Có cần **N7 khoá ghi chú** (mật khẩu) không?
4. Có muốn **N8 phím Vim** + **N15 CRT/âm thanh** (đều là tuỳ chọn, mặc định tắt) không?
5. Bỏ hẳn nhóm AI/cộng tác/graph/plugin — đồng ý chứ?
