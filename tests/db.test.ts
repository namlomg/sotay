import { beforeEach, describe, expect, test } from "bun:test";
import * as store from "../src/db.ts";

beforeEach(() => {
  store.wipeAll();
});

describe("ghi chú", () => {
  test("tạo và đọc lại", () => {
    const note = store.createNote({ title: "Mua sữa", body: "2 hộp" });
    expect(note.id).toBeGreaterThan(0);
    expect(note.title).toBe("Mua sữa");
    expect(note.done).toBe(false);
    expect(note.pinned).toBe(false);
    expect(store.getNote(note.id)?.body).toBe("2 hộp");
  });

  test("lịch sử phiên bản và khôi phục", () => {
    const note = store.createNote({ title: "Bản gốc", body: "nội dung cũ" });
    expect(store.listVersions(note.id)).toHaveLength(1);

    store.updateNote(note.id, { title: "Bản sửa", body: "nội dung mới" });
    expect(store.getNote(note.id)?.title).toBe("Bản sửa");

    const first = store.listVersions(note.id)[0]!;
    const restored = store.restoreVersion(note.id, first.id);
    expect(restored?.title).toBe("Bản gốc");
    expect(restored?.body).toBe("nội dung cũ");
    expect(store.restoreVersion(note.id, 99999)).toBeNull();
  });

  test("cập nhật từng phần, giữ nguyên phần không truyền", () => {
    const note = store.createNote({ title: "A", body: "B" });
    const updated = store.updateNote(note.id, { done: true });
    expect(updated?.done).toBe(true);
    expect(updated?.title).toBe("A");
    expect(updated?.body).toBe("B");
    expect(store.updateNote(9999, { title: "x" })).toBeNull();
  });

  test("lọc đang làm / xong và thống kê", () => {
    const a = store.createNote({ title: "A" });
    store.createNote({ title: "B" });
    store.updateNote(a.id, { done: true });
    expect(store.listNotes({ filter: "active" }).map((note) => note.title)).toEqual(["B"]);
    expect(store.listNotes({ filter: "done" }).map((note) => note.title)).toEqual(["A"]);
    expect(store.stats()).toEqual({ total: 2, done: 1, active: 1, archived: 0, trash: 0 });
  });

  test("sắp xếp: sửa gần nhất trước, ghim lên đầu", async () => {
    const a = store.createNote({ title: "A" });
    const b = store.createNote({ title: "B" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    store.updateNote(a.id, { body: "mới sửa" });
    expect(store.listNotes()[0]?.id).toBe(a.id);
    store.updateNote(b.id, { pinned: true });
    expect(store.listNotes()[0]?.id).toBe(b.id);
  });

  test("xoá mềm vào thùng rác, khôi phục và xoá vĩnh viễn", () => {
    const note = store.createNote({ title: "Tạm", tags: ["rác"] });
    expect(store.listTags()).toEqual([{ name: "rác", count: 1 }]);

    const trashed = store.trashNote(note.id);
    expect(trashed?.deletedAt).not.toBeNull();
    expect(store.listNotes().map((item) => item.id)).toEqual([]);
    expect(store.listNotes({ filter: "trash" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listTags()).toEqual([]);
    expect(store.stats()).toEqual({ total: 0, done: 0, active: 0, archived: 0, trash: 1 });
    expect(store.trashNote(note.id)).toBeNull();

    const restored = store.restoreNote(note.id);
    expect(restored?.deletedAt).toBeNull();
    expect(store.listNotes().map((item) => item.id)).toEqual([note.id]);
    expect(store.listTags()).toEqual([{ name: "rác", count: 1 }]);
    expect(store.restoreNote(note.id)).toBeNull();

    store.trashNote(note.id);
    expect(store.purgeNote(note.id)).toBe(true);
    expect(store.getNote(note.id)).toBeNull();
    expect(store.listTags()).toEqual([]);
    expect(store.purgeNote(note.id)).toBe(false);
  });

  test("lưu trữ và bỏ lưu trữ, giữ thẻ khi quay lại", () => {
    const note = store.createNote({ title: "Lưu trữ", tags: ["việc"] });
    expect(store.archiveNote(note.id)?.archivedAt).not.toBeNull();
    expect(store.listNotes().map((item) => item.id)).toEqual([]);
    expect(store.listNotes({ filter: "archived" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listTags()).toEqual([]);
    expect(store.stats()).toEqual({ total: 1, done: 0, active: 0, archived: 1, trash: 0 });
    expect(store.unarchiveNote(note.id)?.archivedAt).toBeNull();
    expect(store.listNotes().map((item) => item.id)).toEqual([note.id]);
    expect(store.listTags()).toEqual([{ name: "việc", count: 1 }]);
    expect(store.unarchiveNote(note.id)).toBeNull();
  });

  test("không xoá vĩnh viễn ghi chú còn sống", () => {
    const note = store.createNote({ title: "Còn sống" });
    expect(store.purgeNote(note.id)).toBe(false);
  });

  test("dọn ghi chú quá hạn trong thùng rác", () => {
    const note = store.createNote({ title: "Cũ" });
    store.trashNote(note.id);
    expect(store.purgeExpired(30)).toBe(0);
    expect(store.purgeExpired(-1)).toBe(1);
    expect(store.getNote(note.id)).toBeNull();
  });
});

describe("thẻ", () => {
  test("gộp trùng không phân biệt hoa thường và khoảng trắng", () => {
    const note = store.createNote({ title: "A", tags: ["Công việc", "công  việc", "CÔNG VIỆC", "ý tưởng"] });
    expect(note.tags).toHaveLength(2);
    expect(note.tags).toContain("Công việc");
    expect(note.tags).toContain("ý tưởng");
  });

  test("gộp thẻ chỉ khác hoa thường giữa các ghi chú, kể cả chữ có dấu", () => {
    store.createNote({ title: "A", tags: ["Ý tưởng"] });
    const second = store.createNote({ title: "B", tags: ["ý tưởng", "ĐỌC SAU"] });
    expect(second.tags).toContain("Ý tưởng");
    expect(second.tags).toContain("ĐỌC SAU");

    const matches = store.listTags().filter((tag) => tag.name.toLowerCase() === "ý tưởng");
    expect(matches).toEqual([{ name: "Ý tưởng", count: 2 }]);
  });

  test("giới hạn 8 thẻ", () => {
    const tags = Array.from({ length: 12 }, (_, index) => `thẻ ${index}`);
    const note = store.createNote({ title: "A", tags });
    expect(note.tags).toHaveLength(8);
  });

  test("lọc theo thẻ", () => {
    const a = store.createNote({ title: "A", tags: ["việc"] });
    store.createNote({ title: "B" });
    expect(store.listNotes({ tag: "việc" }).map((note) => note.id)).toEqual([a.id]);
  });
});

describe("sắp xếp", () => {
  test("theo cập nhật, tạo, tên và ghim", async () => {
    const beta = store.createNote({ title: "Beta" });
    await Bun.sleep(2);
    const alpha = store.createNote({ title: "Alpha" });
    expect(store.listNotes({ sort: "created" }).map((note) => note.id)).toEqual([alpha.id, beta.id]);
    expect(store.listNotes({ sort: "title" }).map((note) => note.id)).toEqual([alpha.id, beta.id]);

    await Bun.sleep(2);
    store.updateNote(beta.id, { body: "mới" });
    expect(store.listNotes({ sort: "updated" }).map((note) => note.id)).toEqual([beta.id, alpha.id]);

    store.updateNote(alpha.id, { pinned: true });
    expect(store.listNotes({ sort: "pinned" }).map((note) => note.id)).toEqual([alpha.id, beta.id]);
  });
});

describe("tìm kiếm FTS5", () => {
  test("khớp có dấu và không dấu với nguyên âm", () => {
    const note = store.createNote({ title: "Đường phố", body: "Thành phố Hà Nội" });
    expect(store.listNotes({ q: "phố" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listNotes({ q: "pho" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listNotes({ q: "hà nội" }).map((item) => item.id)).toEqual([note.id]);
  });

  test("trả snippet có marker tô sáng", () => {
    store.createNote({ title: "Ghi chú", body: "nội dung đặc biệt ở đây" });
    const [hit] = store.listNotes({ q: "đặc biệt" });
    expect(hit?.snippet).toContain("\u0001");
    expect(hit?.snippet).toContain("\u0002");
  });

  test("khớp đ/Đ và dấu khi gõ không dấu", () => {
    expect(store.foldVietnamese("Đường Dùng")).toBe("duong dung");
    const note = store.createNote({ title: "Đi chợ", body: "mua đồ dùng" });
    expect(store.listNotes({ q: "di cho" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listNotes({ q: "do dung" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listNotes({ q: "DI CHO" }).map((item) => item.id)).toEqual([note.id]);
    expect(store.listNotes({ q: "đi chợ" }).map((item) => item.id)).toEqual([note.id]);
  });

  test("không lỗi cú pháp với ký tự đặc biệt", () => {
    store.createNote({ title: "A", body: "b" });
    expect(() => store.listNotes({ q: 'a" OR * ( NEAR' })).not.toThrow();
  });

  test("cập nhật nội dung thì index FTS đổi theo", () => {
    const note = store.createNote({ title: "Ghi chú", body: "từ khoá cũ" });
    store.updateNote(note.id, { body: "từ khoá mới" });
    expect(store.listNotes({ q: "cũ" }).length).toBe(0);
    expect(store.listNotes({ q: "mới" }).map((item) => item.id)).toEqual([note.id]);
  });
});
