# 03 — Ý tưởng

Chưa chốt. Ghi tự do, chốt sau.

## Giao diện

- Màn hình khởi động kiểu DOS: gõ `NOTES` rồi enter mới vào app.
- Bảng lệnh (command palette) mở bằng `/` hoặc Ctrl+K: `new`, `tag cong-viec`, `export`.
- Hiệu ứng CRT/scanline bật tắt trong Cài đặt; mặc định tắt để dễ đọc.
- Con trỏ nhấp nháy kiểu terminal trong ô tìm kiếm.
- Âm thanh bàn phím cơ khi gõ (tuỳ chọn, mặc định tắt).
- Hai chế độ xem: danh sách (hiện tại) và "thẻ dán tường" (masonry).
- Cửa sổ thứ hai mở song song để soạn 2 ghi chú.
- Thanh tiêu đề đổi màu theo thẻ đang lọc (vẫn 1 màu nhấn).

## Dữ liệu & tìm kiếm

- Chấm đỏ trên tab khi có ghi chú quá hạn.
- Tìm bằng tiếng Việt không dấu: thêm cột `body_ascii` + FTS riêng.
- Gợi ý "ghi chú liên quan" dựa trên trùng thẻ.
- Thống kê: số ghi chú theo tuần (heatmap kiểu GitHub, tông xám).
- Lưu lịch sử thay đổi dạng diff để xem lại.
- Mã hoá DB bằng mật khẩu (SQLCipher) nếu cần riêng tư.

## Quy trình

- Ghi chú nhanh từ khay hệ thống / phím tắt toàn cục.
- Chế độ "họp": tạo ghi chú với mẫu ngày giờ + người tham gia.
- Nhắc hẹn bằng Notification API (khi đã có PWA).
- Chia sẻ file `.md` qua Web Share API trên điện thoại.
- CLI đi kèm: `notes add "..."`, `notes ls`, dùng chung `data/notes.db`.
- Đồng bộ qua Git: mỗi ghi chú là 1 file `.md`, commit tự động.

## Kỹ thuật

- Chuyển sang Turso/libSQL khi cần online, giữ nguyên schema.
- Service worker viết tay (không Workbox) để offline.
- Font tự host dạng woff2 subset tiếng Việt.
- Đo hiệu năng: mục tiêu < 50ms cho 10.000 ghi chú khi tìm FTS5.
- Dùng `Bun.build` nén + hash tên file cho production.
