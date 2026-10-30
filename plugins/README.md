# Plugin cục bộ

Thả file `.ts` hoặc `.js` vào thư mục này rồi khởi động lại server. File bắt đầu bằng `_` sẽ bị bỏ qua.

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

Hook hiện có:

- `onStartup()`: chạy khi server khởi động.
- `onNoteSaved(note)`: sau khi tạo/sửa/khôi phục ghi chú hoặc đổi việc.
- `onNoteDeleted(id)`: sau khi xoá vĩnh viễn.

Lỗi trong plugin được ghi vào `GET /api/plugins`, không làm sập server.
