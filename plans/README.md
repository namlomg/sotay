# Kế hoạch & ý tưởng — GHI CHÚ RETRO

Thư mục này chứa toàn bộ quyết định, kế hoạch và ý tưởng của dự án. Code không nằm ở đây.

| Tệp | Nội dung |
| --- | --- |
| [01-ke-hoach.md](01-ke-hoach.md) | Mục tiêu, phạm vi, các pha, trạng thái |
| [02-tinh-nang.md](02-tinh-nang.md) | Đã có / còn thiếu / backlog ưu tiên |
| [03-y-tuong.md](03-y-tuong.md) | Ý tưởng chưa chốt |
| [04-kien-truc-db.md](04-kien-truc-db.md) | Stack, schema SQLite, quyết định kỹ thuật |
| [05-ke-hoach-rui-ro-va-tinh-nang.md](05-ke-hoach-rui-ro-va-tinh-nang.md) | Kế hoạch sửa rủi ro (R1–R13) + nghiên cứu tính năng + lộ trình 5 sprint |
| [06-tinh-nang-noi-bat.md](06-tinh-nang-noi-bat.md) | 16 tính năng khác biệt hoá + 4 "signature feature" |

## Quy ước

- Mỗi thay đổi lớn: cập nhật tệp tương ứng + ghi ngày.
- Trạng thái dùng chung: `XONG` / `ĐANG LÀM` / `CHỜ` / `BỎ`.
- Ưu tiên dùng chung: `P0` (phải có), `P1` (nên có), `P2` (để sau).

## Chạy app

```powershell
bun run dev     # http://localhost:3123
bun run start   # không watch
```

- Dữ liệu: `data/notes.db` (SQLite, WAL, FTS5)
- Bundle client: `public/app.js` (Bun.build, tạo lại mỗi lần khởi động)
- 0 dependency: không React/Next/Tailwind/ORM
