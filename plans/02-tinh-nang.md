# 02 — Tính năng

Cập nhật: 2026-10-27

## Đã có (v1)

| Tính năng | Ghi chú |
| --- | --- |
| Tạo / sửa / xoá ghi chú | API + UI, tự lưu sau 700ms |
| Tiêu đề, nội dung, thẻ | Tối đa 8 thẻ/ghi chú, 24 ký tự/thẻ |
| Đánh dấu xong | Tab ĐANG LÀM / XONG |
| Ghim | Ghim lên đầu danh sách |
| Tìm kiếm FTS5 | Tìm tiêu đề + nội dung, tô sáng kết quả |
| Lọc theo thẻ | Bấm thẻ ở sidebar |
| Tab lọc | Tất cả / Đang làm / Xong |
| Modal xoá | Có xác nhận, khoá cuộn nền |
| Toast | Thông báo lưu/xoá/lỗi |
| Phím tắt | Ctrl+K tìm, Ctrl+N tạo, Ctrl+S lưu, Esc đóng |
| SSR + JSON API | Dùng được khi JS lỗi, URL chia sẻ được trạng thái lọc |
| Responsive | Mobile: editor toàn màn hình |
| Việt hoá | 100% chuỗi UI, ngày giờ `vi-VN` |

## Còn thiếu — ưu tiên P0

| # | Tính năng | Vì sao cần | Trạng thái |
| --- | --- | --- | --- |
| 1 | Hoàn tác xoá (thùng rác, xoá mềm) | Xoá hiện tại là mất vĩnh viễn | CHỜ |
| 2 | Sắp xếp danh sách | Hiện chỉ theo ghim + cập nhật | CHỜ |
| 3 | Xuất / nhập dữ liệu (JSON, Markdown) | Sao lưu, chuyển máy | CHỜ |
| 4 | Lưu nháp khi mất mạng | `fetch` lỗi là mất nội dung đang gõ | CHỜ |
| 5 | Test tự động (`bun:test`) | Chưa có test nào cho DB/API | CHỜ |
| 6 | Font tự host + PWA | Google Fonts cần mạng, chưa cài được lên điện thoại | CHỜ |

## Còn thiếu — P1

| # | Tính năng | Ghi chú |
| --- | --- | --- |
| 7 | Markdown trong nội dung | Hiện chỉ hiển thị văn bản thuần |
| 8 | Checklist trong ghi chú | `- [ ]` kiểu todo |
| 9 | Gợi ý thẻ khi gõ, đổi tên thẻ | Tránh gõ sai tạo thẻ rác |
| 10 | Dark mode | Thêm bộ token xám tối, giữ 1 màu nhấn |
| 11 | CSP + giới hạn tần suất | Dù chạy local vẫn nên có |
| 12 | Tìm nâng cao (ngày, kết hợp thẻ) | Hiện chỉ full-text + 1 thẻ |
| 13 | Mẫu ghi chú (template) | Họp, nhật ký, ý tưởng |
| 14 | Phân trang / tải thêm | API đang giới hạn 500 |

## Còn thiếu — P2

| # | Tính năng |
| --- | --- |
| 15 | Nhắc hẹn / hạn chót |
| 16 | Lịch sử phiên bản ghi chú |
| 17 | Đính kèm ảnh/tệp |
| 18 | Đồng bộ đa thiết bị (Turso/libSQL) + đăng nhập |
| 19 | Đa ngôn ngữ (i18n) |
| 20 | Kéo thả sắp xếp, ghim nhiều cấp |
| 21 | Chia sẻ ghi chú qua link chỉ đọc |

## Lỗi / điểm cần siết

- Modal chưa trap focus, chưa trả focus về nút mở.
- Đóng tab khi đang gõ ghi chú mới: chỉ cứu được bằng `keepalive`, chưa chắc chắn.
- Thẻ cho phép ký tự lạ, chỉ chặn dấu phẩy và ký tự điều khiển.
- `đ/Đ` không được gộp dấu khi tìm kiếm FTS5.
- Chưa có giới hạn số thẻ hiển thị ở sidebar.
- Log console hiển thị sai dấu trên PowerShell (chỉ là encoding terminal).
