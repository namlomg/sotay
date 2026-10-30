import { beforeEach, describe, expect, test } from "bun:test";
import * as store from "../src/db.ts";
import { handleRequest } from "../src/server.ts";

beforeEach(() => {
  store.wipeAll();
});

function call(path: string, init?: RequestInit): Promise<Response> {
  return handleRequest(new Request(`http://127.0.0.1${path}`, init));
}

function send(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

describe("API ghi chú", () => {
  test("danh sách rỗng đúng cấu trúc", async () => {
    const response = await call("/api/notes");
    expect(response.status).toBe(200);
    const data = (await response.json()) as { notes: unknown[]; tags: unknown[]; stats: { total: number } };
    expect(data.notes).toEqual([]);
    expect(data.tags).toEqual([]);
    expect(data.stats.total).toBe(0);
  });

  test("thẻ đang lọc vẫn hiện khi không còn ghi chú", async () => {
    const response = await call("/api/notes?tag=th%E1%BA%BB%20%C4%91%C3%A3%20m%E1%BA%A5t");
    expect(response.status).toBe(200);
    const data = (await response.json()) as { notes: unknown[]; tags: { name: string; count: number }[] };
    expect(data.notes).toEqual([]);
    expect(data.tags).toContainEqual({ name: "thẻ đã mất", count: 0 });
  });

  test("tạo rồi đọc lại qua bộ lọc", async () => {
    const created = await call("/api/notes", send("POST", { title: "Họp nhóm", body: "chốt kế hoạch", tags: ["việc"] }));
    expect(created.status).toBe(201);
    const { note } = (await created.json()) as { note: { id: number } };
    expect(note.id).toBeGreaterThan(0);

    const list = await call("/api/notes?q=ke%20hoach");
    const data = (await list.json()) as { notes: { id: number }[] };
    expect(data.notes.map((item) => item.id)).toEqual([note.id]);
  });

  test("cập nhật và đánh dấu xong", async () => {
    const note = store.createNote({ title: "A" });
    const response = await call(`/api/notes/${note.id}`, send("PATCH", { done: true, title: "B" }));
    expect(response.status).toBe(200);
    const data = (await response.json()) as { note: { done: boolean; title: string } };
    expect(data.note.done).toBe(true);
    expect(data.note.title).toBe("B");
  });

  test("xoá mềm, khôi phục rồi xoá vĩnh viễn", async () => {
    const note = store.createNote({ title: "A" });

    const response = await call(`/api/notes/${note.id}`, { method: "DELETE" });
    expect(response.status).toBe(200);
    const deleted = (await response.json()) as { note: { deletedAt: string | null } };
    expect(deleted.note.deletedAt).not.toBeNull();

    const alive = (await (await call("/api/notes")).json()) as { notes: { id: number }[] };
    expect(alive.notes).toEqual([]);

    const trash = (await (await call("/api/notes?filter=trash")).json()) as { notes: { id: number }[] };
    expect(trash.notes.map((item) => item.id)).toEqual([note.id]);

    const restored = await call(`/api/notes/${note.id}/restore`, { method: "POST" });
    expect(restored.status).toBe(200);
    expect(store.getNote(note.id)?.deletedAt).toBeNull();

    await call(`/api/notes/${note.id}`, { method: "DELETE" });
    const purged = await call(`/api/notes/${note.id}/purge`, { method: "DELETE" });
    expect(purged.status).toBe(200);
    expect(store.getNote(note.id)).toBeNull();
  });

  test("lưu trữ và bỏ lưu trữ qua API", async () => {
    const note = store.createNote({ title: "A" });
    const archived = await call(`/api/notes/${note.id}/archive`, { method: "POST" });
    expect(archived.status).toBe(200);
    expect(store.getNote(note.id)?.archivedAt).not.toBeNull();
    const list = (await (await call("/api/notes?filter=archived")).json()) as { notes: { id: number }[] };
    expect(list.notes.map((item) => item.id)).toEqual([note.id]);
    const unarchived = await call(`/api/notes/${note.id}/unarchive`, { method: "POST" });
    expect(unarchived.status).toBe(200);
    expect(store.getNote(note.id)?.archivedAt).toBeNull();
  });

  test("mã không hợp lệ và không tồn tại", async () => {
    expect((await call("/api/notes/0", send("PATCH", { title: "x" }))).status).toBe(400);
    expect((await call("/api/notes/9999", send("PATCH", { title: "x" }))).status).toBe(404);
    expect((await call("/api/notes/9999", { method: "DELETE" })).status).toBe(404);
    expect((await call("/api/notes/9999/restore", { method: "POST" })).status).toBe(404);
    expect((await call("/api/notes/9999/archive", { method: "POST" })).status).toBe(404);
    expect((await call("/api/notes/9999/unarchive", { method: "POST" })).status).toBe(404);
    expect((await call("/api/notes/9999/purge", { method: "DELETE" })).status).toBe(404);
    expect((await call("/khong-ton-tai")).status).toBe(404);
  });

  test("hoàn tác chỉ nhận POST, thanh lọc chỉ nhận DELETE", async () => {
    const note = store.createNote({ title: "A" });
    expect((await call(`/api/notes/${note.id}/restore`, { method: "GET" })).status).toBe(405);
    expect((await call(`/api/notes/${note.id}/purge`, { method: "POST" })).status).toBe(405);
  });

  test("JSON hỏng trả 400", async () => {
    const response = await call("/api/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{hong",
    });
    expect(response.status).toBe(400);
  });

  test("payload quá lớn trả 413", async () => {
    const response = await call("/api/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "x".repeat(260_000) }),
    });
    expect(response.status).toBe(413);
  });
});

describe("xuất nhập dữ liệu", () => {
  test("xuất JSON kèm ghi chú trong thùng rác", async () => {
    const alive = store.createNote({ title: "Còn sống", body: "nội dung", tags: ["việc"] });
    const dead = store.createNote({ title: "Đã xoá" });
    store.trashNote(dead.id);

    const response = await call("/api/export?format=json");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("content-disposition")).toContain(".json");

    const data = (await response.json()) as {
      app: string;
      schemaVersion: number;
      notes: { id: number; title: string; deletedAt: string | null }[];
    };
    expect(data.app).toBe("retro-notes");
    expect(data.schemaVersion).toBe(4);
    expect(data.notes.map((note) => note.id).sort()).toEqual([alive.id, dead.id].sort());
    expect(data.notes.find((note) => note.id === dead.id)?.deletedAt).not.toBeNull();
  });

  test("xuất Markdown có thẻ, nội dung và mục thùng rác", async () => {
    store.createNote({ title: "Kế hoạch", body: "dòng một\ndòng hai", tags: ["việc", "gấp"] });
    const dead = store.createNote({ title: "Bản nháp" });
    store.trashNote(dead.id);

    const response = await call("/api/export?format=markdown");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain(".md");
    const text = await response.text();
    expect(text).toContain("# Ghi chú Retro");
    expect(text).toContain("## Kế hoạch");
    expect(text).toContain("#việc");
    expect(text).toContain("dòng hai");
    expect(text).toContain("# Thùng rác");
    expect(text).toContain("Đã xoá:");
  });

  test("định dạng xuất lạ trả 400", async () => {
    expect((await call("/api/export?format=xml")).status).toBe(400);
  });

  test("nhập lại bản xuất giữ mã, thẻ, lưu trữ và trạng thái thùng rác", async () => {
    const alive = store.createNote({ title: "Giữ nguyên", body: "thân", tags: ["một", "hai"], pinned: true });
    const dead = store.createNote({ title: "Trong thùng rác", body: "cũ" });
    store.trashNote(dead.id);
    const archived = store.createNote({ title: "Đã lưu trữ", body: "yên" });
    store.archiveNote(archived.id);

    const payload = await (await call("/api/export?format=json")).text();
    store.wipeAll();

    const response = await call("/api/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
    });
    expect(response.status).toBe(200);
    const report = (await response.json()) as { added: number; skipped: number; failed: number };
    expect(report).toEqual({ added: 3, skipped: 0, failed: 0, errors: [] });

    const restoredAlive = store.getNote(alive.id);
    expect(restoredAlive?.title).toBe("Giữ nguyên");
    expect(restoredAlive?.body).toBe("thân");
    expect(restoredAlive?.tags).toEqual(["một", "hai"]);
    expect(restoredAlive?.pinned).toBe(true);
    expect(store.getNote(dead.id)?.deletedAt).not.toBeNull();
    expect(store.getNote(archived.id)?.archivedAt).not.toBeNull();
  });

  test("bỏ qua ghi chú trùng mã hoặc trùng tiêu đề và thời điểm tạo", async () => {
    const note = store.createNote({ title: "Trùng" });
    store.createNote({ title: "Khác" });

    const byId = await call(
      "/api/import",
      send("POST", { schemaVersion: 2, notes: [{ id: note.id, title: "Trùng" }] }),
    );
    expect(((await byId.json()) as { skipped: number }).skipped).toBe(1);

    const byFingerprint = await call(
      "/api/import",
      send("POST", {
        schemaVersion: 2,
        notes: [{ title: "Trùng", createdAt: note.createdAt }],
      }),
    );
    expect(((await byFingerprint.json()) as { skipped: number }).skipped).toBe(1);

    const inBatch = await call(
      "/api/import",
      send("POST", {
        schemaVersion: 2,
        notes: [
          { title: "Mới", createdAt: "2024-01-01T00:00:00.000Z" },
          { title: "Mới", createdAt: "2024-01-01T00:00:00.000Z" },
        ],
      }),
    );
    expect(((await inBatch.json()) as { added: number }).added).toBe(1);
  });

  test("báo cáo mục lỗi và từ chối phiên bản lạ", async () => {
    const response = await call(
      "/api/import",
      send("POST", {
        schemaVersion: 2,
        notes: [null, { title: "hỏng ngày", createdAt: "không phải ngày" }, { title: "Hợp lệ" }],
      }),
    );
    expect(response.status).toBe(200);
    const report = (await response.json()) as { added: number; failed: number; errors: string[] };
    expect(report.added).toBe(1);
    expect(report.failed).toBe(2);
    expect(report.errors).toHaveLength(2);

    expect((await call("/api/import", send("POST", { schemaVersion: 99, notes: [] }))).status).toBe(400);
    expect((await call("/api/import", send("POST", { schemaVersion: 2 }))).status).toBe(400);
  });

  test("lịch sử phiên bản qua API", async () => {
    const note = store.createNote({ title: "Gốc", body: "cũ" });
    const list = await call(`/api/notes/${note.id}/versions`);
    expect(list.status).toBe(200);
    const first = (await list.json()) as { versions: { id: number; title: string }[] };
    expect(first.versions).toHaveLength(1);

    await call(`/api/notes/${note.id}`, send("PATCH", { title: "Mới", body: "mới" }));
    const restored = await call(`/api/notes/${note.id}/versions/${first.versions[0]!.id}/restore`, { method: "POST" });
    expect(restored.status).toBe(200);
    const data = (await restored.json()) as { note: { title: string; body: string } };
    expect(data.note.title).toBe("Gốc");
    expect(data.note.body).toBe("cũ");
    expect((await call(`/api/notes/${note.id}/versions/99999/restore`, { method: "POST" })).status).toBe(404);
  });

  test("toán hạng tìm kiếm tag/is/due", async () => {
    const due = new Date(Date.now() + 86_400_000).toISOString();
    const match = store.createNote({ title: "Việc gấp", tags: ["việc"], dueAt: due });
    store.createNote({ title: "Việc xong", tags: ["việc"], dueAt: due, done: true });

    const response = await call(`/api/notes?q=${encodeURIComponent("is:active tag:việc due:week")}`);
    expect(response.status).toBe(200);
    const data = (await response.json()) as { notes: { id: number }[] };
    expect(data.notes.map((note) => note.id)).toEqual([match.id]);
  });

  test("lọc ghim và quá hạn", async () => {
    const pinned = store.createNote({ title: "Ghim", pinned: true });
    const overdue = store.createNote({ title: "Trễ", dueAt: new Date(Date.now() - 3_600_000).toISOString() });
    const pinnedList = (await (await call(`/api/notes?q=${encodeURIComponent("is:pinned")}`)).json()) as {
      notes: { id: number }[];
    };
    expect(pinnedList.notes.map((note) => note.id)).toEqual([pinned.id]);

    const dueList = (await (await call(`/api/notes?q=${encodeURIComponent("due:overdue")}`)).json()) as {
      notes: { id: number }[];
    };
    expect(dueList.notes.map((note) => note.id)).toEqual([overdue.id]);
  });
});

describe("trang HTML", () => {
  test("escape nội dung người dùng", async () => {
    store.createNote({ title: "<script>alert(1)</script>", body: "ok" });
    const response = await call("/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("có tiếng Việt và font tự khai báo", async () => {
    const html = await (await call("/")).text();
    expect(html).toContain('lang="vi"');
    expect(html).toContain("GHI CHÚ");
  });
});
