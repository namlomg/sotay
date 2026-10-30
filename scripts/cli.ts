import * as store from "../src/db.ts";

const args = Bun.argv.slice(2);
const command = args[0] ?? "help";

function tagsOf(text: string): string[] {
  return [...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,24})/gu)].map((match) => match[1]!).slice(0, 8);
}

function dueOf(text: string): string | null {
  const match = text.match(/@(today|tomorrow|\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2})/i);
  if (!match) return null;
  const value = match[1]!.toLowerCase();
  const now = new Date();
  if (value === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9).toISOString();
  if (value === "tomorrow") return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year!, month! - 1, day!, 9).toISOString();
  }
  const [hour, minute] = value.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour!, minute!).toISOString();
}

function clean(text: string): string {
  return text
    .replace(/(?:^|\s)#[\p{L}\p{N}_-]{1,24}/gu, "")
    .replace(/@(today|tomorrow|\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2})/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function printNote(note: { id: number; title: string; updatedAt: string; tags: string[]; done: boolean }): void {
  const tags = note.tags.length ? ` #${note.tags.join(" #")}` : "";
  console.log(`${note.done ? "[x]" : "[ ]"} #${note.id} ${note.title || "(chưa đặt tên)"}${tags} · ${new Date(note.updatedAt).toLocaleString("vi-VN")}`);
}

switch (command) {
  case "add": {
    const raw = args.slice(1).join(" ").trim();
    if (!raw) {
      console.error("Dùng: sotay add \"mua sữa #việc @tomorrow\"");
      process.exitCode = 1;
      break;
    }
    const note = store.createNote({ title: clean(raw), tags: tagsOf(raw), dueAt: dueOf(raw) });
    console.log(`Đã tạo #${note.id}: ${note.title}`);
    break;
  }
  case "search": {
    const query = args.slice(1).join(" ").trim();
    const notes = store.listNotes({ q: query, filter: "all", sort: "updated" });
    if (notes.length === 0) console.log("Không có kết quả.");
    else notes.forEach(printNote);
    break;
  }
  case "today": {
    const note = store.dailyNote();
    console.log(`Nhật ký hôm nay: #${note.id} ${note.title}`);
    break;
  }
  case "tasks": {
    const tasks = store.listTasks();
    if (tasks.length === 0) console.log("Không có việc.");
    for (const task of tasks) console.log(`${task.done ? "[x]" : "[ ]"} ${task.text} · ${task.noteTitle || "Chưa đặt tên"}`);
    break;
  }
  case "help":
  default:
    console.log(`SỔ TAY CLI
  sotay add "nội dung #thẻ @tomorrow"
  sotay search "từ khóa"
  sotay today
  sotay tasks
  sotay help`);
}
