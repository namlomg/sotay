import { Database } from "bun:sqlite";

type Store = typeof import("../src/db.ts");

type Scenario = {
  title: string;
  body: string;
  tags?: string[];
  done?: boolean;
  pinned?: boolean;
  ageHours?: number;
  trashHours?: number;
};

const LONG_PARAGRAPH = `Một ghi chú dài để kiểm tra cách hiển thị nhiều đoạn văn, khoảng trắng và dấu câu tiếng Việt.

Đoạn thứ hai có liên kết https://example.com/tai-lieu?q=ghi%20ch%C3%BA và một danh sách:
- Việc thứ nhất
- Việc thứ hai
- Việc thứ ba

Đoạn cuối có trích dẫn “trong ngoặc kép”, dấu & và ký tự < > để kiểm tra escape.`;

const CHECKLIST_BODY = `Việc hôm nay:
[ ] Gửi báo cáo tuần
[x] Họp nhóm lúc 9h
[ ] Cập nhật tài liệu
	- tab đầu dòng
	- xuống dòng giữ nguyên

Ghi chú thêm: ưu tiên việc gấp trước.`;

const HUGE_BODY = Array.from(
  { length: 60 },
  (_, index) =>
    `Đoạn ${index + 1}: đây là nội dung dài để kiểm tra giới hạn 2 dòng ở danh sách, cuộn trong trình soạn thảo và tốc độ tải. ` +
    "Thành phố Hà Nội, Đà Nẵng, Hồ Chí Minh cùng nhiều địa danh khác.",
).join("\n\n");

const SCENARIOS: Scenario[] = [
  {
    title: "Chào mừng đến GHI CHÚ",
    body: `Đây là dữ liệu demo để xem mọi trạng thái giao diện.

• Ctrl+N tạo ghi chú mới
• Ctrl+K tìm kiếm
• Gõ #thẻ trong ô thẻ để phân loại
• Xoá sẽ chuyển vào THÙNG RÁC và có 10 giây để HOÀN TÁC
• Thùng rác tự dọn sau 30 ngày`,
    tags: ["hướng dẫn", "bắt đầu"],
    pinned: true,
    ageHours: 0.5,
  },
  {
    title: "Đã ghim và đã xong",
    body: "Một ghi chú vừa ghim vừa đánh dấu xong để kiểm tra thứ tự ưu tiên.",
    tags: ["demo", "trạng thái"],
    pinned: true,
    done: true,
    ageHours: 3,
  },
  {
    title: "Ghi chú nhiều đoạn văn",
    body: LONG_PARAGRAPH,
    tags: ["demo", "định dạng"],
    ageHours: 5,
  },
  {
    title: "Đi chợ Đà Lạt 🥬",
    body: "Mua: đậu hũ, đường, sữa đặc, rau cải.\nGhé tiệm bánh mì gần chợ.\nNgân sách: 250.000đ.",
    tags: ["đời sống", "mua sắm"],
    ageHours: 8,
  },
  {
    title: "Đường phố Hà Nội",
    body: "Thành phố Hà Nội mùa thu, đường phố ngập lá vàng. Từ khoá tìm kiếm: đặc biệt, Đông Á.",
    tags: ["địa điểm", "mùa thu"],
    ageHours: 12,
  },
  {
    title: "Chỉ có tiêu đề",
    body: "",
    tags: ["tối giản"],
    ageHours: 18,
  },
  {
    title: "",
    body: "Ghi chú chỉ có nội dung, không có tiêu đề. Danh sách sẽ hiện “Chưa đặt tên”.",
    tags: ["tối giản"],
    ageHours: 26,
  },
  {
    title: "",
    body: "",
    ageHours: 30,
  },
  {
    title: '<script>alert("xss")</script>',
    body: '<img src=x onerror="alert(1)"> & “trích dẫn” <b>không được chạy</b>',
    tags: ["bảo mật", "<thẻ lạ>"],
    ageHours: 36,
  },
  {
    title: "Chuỗi dài không khoảng trắng",
    body:
      "https://vi.wikipedia.org/wiki/" +
      "giao_thong_cong_cong_".repeat(7) +
      "\n\n" +
      "x".repeat(120),
    tags: ["định dạng"],
    ageHours: 48,
  },
  {
    title: "Ghi chú có 8 thẻ",
    body: "Kiểm tra danh sách thẻ dài và cách xuống dòng trên sidebar.",
    tags: ["công việc", "cá nhân", "ý tưởng", "học tập", "sức khoẻ", "tài chính", "du lịch", "đọc sau"],
    ageHours: 60,
  },
  {
    title: "Thẻ trùng hoa thường",
    body: "Gõ “Công việc”, “công  việc”, “CÔNG VIỆC” phải gộp thành một thẻ.",
    tags: ["Công việc", "công  việc", "CÔNG VIỆC", "Ý tưởng"],
    ageHours: 72,
  },
  {
    title: "Nộp báo cáo tuần",
    body: "Đã gửi cho quản lý. Kiểm tra giao diện gạch ngang và độ mờ của ghi chú xong.",
    tags: ["công việc"],
    done: true,
    ageHours: 84,
  },
  {
    title: "Danh sách việc hôm nay",
    body: CHECKLIST_BODY,
    tags: ["công việc", "demo"],
    ageHours: 96,
  },
  {
    title:
      "Tiêu đề rất dài để kiểm tra cắt dòng trên một dòng: " +
      "một hai ba bốn năm sáu bảy tám chín mười ".repeat(3),
    body: "Tiêu đề dài phải bị cắt bằng dấu ba chấm, không làm vỡ bố cục.",
    tags: ["định dạng"],
    ageHours: 108,
  },
  {
    title: "Nội dung rất dài (khoảng 5.000 ký tự)",
    body: HUGE_BODY,
    tags: ["demo", "hiệu năng"],
    ageHours: 120,
  },
  {
    title: "Ghi chú cũ từ tháng trước",
    body: "Ngày cập nhật cũ để kiểm tra định dạng ngày tháng trên thẻ ghi chú.",
    tags: ["lưu trữ"],
    ageHours: 40 * 24,
  },
  {
    title: "Ký tự đặc biệt & dấu câu",
    body: '“Ngoặc kép”, ‘ngoặc đơn’, dấu &, <, >, \\, /, %, $, #, @, ! và dấu ba chấm…',
    tags: ["định dạng", "ký tự"],
    ageHours: 144,
  },
  {
    title: "Đi chợ sáng",
    body: "mua rau cải, đậu hũ. Tìm “di cho” vẫn khớp nhờ FTS chuẩn hoá dấu tiếng Việt.",
    tags: ["tìm kiếm"],
    ageHours: 168,
  },
  {
    title: "Việc đang làm có thẻ trùng thùng rác",
    body: "Thẻ “công việc” xuất hiện ở cả ghi chú sống và ghi chú trong thùng rác; sidebar chỉ đếm ghi chú sống.",
    tags: ["công việc", "demo"],
    ageHours: 2,
  },
  {
    title: "Đã xoá hôm qua",
    body: "Ghi chú trong thùng rác 1 ngày. Có thể khôi phục hoặc xoá vĩnh viễn.",
    tags: ["rác"],
    trashHours: 24,
  },
  {
    title: "Đã xoá 10 ngày",
    body: "Thẻ của ghi chú này không được xuất hiện trên sidebar.",
    tags: ["rác", "công việc"],
    trashHours: 10 * 24,
  },
  {
    title: "Đã xoá 25 ngày (gần hết hạn)",
    body: "Còn 5 ngày nữa là bị dọn tự động theo quy định lưu 30 ngày.",
    tags: ["rác"],
    trashHours: 25 * 24,
  },
  {
    title: "Đã xoá nhưng từng ghim",
    body: "Kiểm tra hiển thị trạng thái trong thùng rác: không còn nút ghim, chỉ có khôi phục và xoá vĩnh viễn.",
    tags: ["demo"],
    pinned: true,
    done: true,
    trashHours: 5 * 24,
  },
];

function ago(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

export function seedDemo(store: Store): { alive: number; trash: number } {
  store.wipeAll();

  const created: { id: number; scenario: Scenario }[] = [];
  for (const scenario of SCENARIOS) {
    const note = store.createNote({
      title: scenario.title,
      body: scenario.body,
      tags: scenario.tags,
      done: scenario.done,
      pinned: scenario.pinned,
    });
    created.push({ id: note.id, scenario });
  }

  const raw = new Database(store.DB_PATH);
  raw.exec("PRAGMA busy_timeout = 5000");

  const update = raw.query("UPDATE notes SET created_at = ?, updated_at = ?, deleted_at = ? WHERE id = ?");
  try {
    for (const { id, scenario } of created) {
      if (scenario.trashHours !== undefined) {
        const deletedAt = ago(scenario.trashHours);
        update.run(ago(scenario.trashHours + 48), deletedAt, deletedAt, id);
      } else {
        const hours = scenario.ageHours ?? 24;
        update.run(ago(hours + 24), ago(hours), null, id);
      }
    }
  } finally {
    update.finalize();
    raw.close();
  }

  const alive = SCENARIOS.filter((scenario) => scenario.trashHours === undefined).length;
  return { alive, trash: SCENARIOS.length - alive };
}

if (import.meta.main) {
  process.env.DB_PATH ??= "data/demo.db";
  const store = await import("../src/db.ts");
  const { alive, trash } = seedDemo(store);
  console.log(`Đã tạo ${alive} ghi chú sống + ${trash} ghi chú trong thùng rác.`);
  console.log(`DB demo: ${store.DB_PATH}`);
  console.log("Xem: bun run demo  →  http://localhost:3124");
}
