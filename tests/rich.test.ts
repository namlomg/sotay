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

describe("nội dung giàu định dạng", () => {
  test("lưu HTML đã lọc và tìm được theo văn bản thuần", async () => {
    const response = await call(
      "/api/notes",
      send("POST", {
        title: "Định dạng",
        body: `<p>Xin <b>chào</b></p><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">bấm</a>`,
      }),
    );
    expect(response.status).toBe(201);
    const { note } = (await response.json()) as {
      note: { body: string; bodyText: string; id: number };
    };
    expect(note.body).toContain("<b>chào</b>");
    expect(note.body).not.toContain("<script");
    expect(note.body).not.toContain("onerror");
    expect(note.body).not.toContain("javascript:");
    expect(note.bodyText).toContain("Xin chào");
    expect(note.bodyText).toContain("bấm");

    const search = await call("/api/notes?q=ch%C3%A0o");
    const data = (await search.json()) as { notes: { id: number }[] };
    expect(data.notes.map((item) => item.id)).toEqual([note.id]);
  });

  test("hạn chót được lưu, nhắc đúng lúc và tắt khi xong", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const created = await call("/api/notes", send("POST", { title: "Hẹn", dueAt: past }));
    expect(created.status).toBe(201);
    const { note } = (await created.json()) as { note: { id: number; dueAt: string | null } };
    expect(note.dueAt).toBe(past);

    const reminders = (await (await call("/api/reminders")).json()) as { notes: { id: number }[] };
    expect(reminders.notes.map((item) => item.id)).toEqual([note.id]);

    await call(`/api/notes/${note.id}`, send("PATCH", { done: true }));
    const afterDone = (await (await call("/api/reminders")).json()) as { notes: unknown[] };
    expect(afterDone.notes).toEqual([]);

    expect((await call(`/api/notes/${note.id}`, send("PATCH", { dueAt: "không phải ngày" }))).status).toBe(400);
  });
});

describe("tệp đính kèm", () => {
  test("tải lên, đọc, tải xuống và xoá tệp", async () => {
    const note = store.createNote({ title: "Có tệp" });
    const form = new FormData();
    form.append("file", new File(["xin chào"], "ghi chú.txt", { type: "text/plain" }));

    const uploaded = await call(`/api/notes/${note.id}/attachments`, { method: "POST", body: form });
    expect(uploaded.status).toBe(201);
    const { attachment } = (await uploaded.json()) as {
      attachment: { id: number; noteId: number; name: string; size: number; mime: string };
    };
    expect(attachment).toMatchObject({ noteId: note.id, name: "ghi chú.txt", size: 9, mime: "text/plain" });
    expect(store.getNote(note.id)?.attachments.map((item) => item.id)).toEqual([attachment.id]);

    const inline = await call(`/api/attachments/${attachment.id}`);
    expect(inline.status).toBe(200);
    expect(inline.headers.get("content-type")).toBe("text/plain");
    expect(inline.headers.get("content-disposition")).toContain("inline");
    expect(inline.headers.get("accept-ranges")).toBe("bytes");
    expect(await inline.text()).toBe("xin chào");

    const partial = await call(`/api/attachments/${attachment.id}`, { headers: { range: "bytes=0-2" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-range")).toBe("bytes 0-2/9");
    expect(await partial.text()).toBe("xin");

    const download = await call(`/api/attachments/${attachment.id}?download=1`);
    expect(download.headers.get("content-type")).toBe("application/octet-stream");
    expect(download.headers.get("content-disposition")).toContain("attachment");

    expect((await call(`/api/attachments/${attachment.id}`, { method: "DELETE" })).status).toBe(200);
    expect(store.getStoredAttachment(attachment.id)).toBeNull();
    expect((await call(`/api/attachments/${attachment.id}`)).status).toBe(404);
  });

  test("từ chối tệp rỗng và ghi chú không tồn tại", async () => {
    const note = store.createNote({ title: "Có tệp" });
    const empty = new FormData();
    empty.append("file", new File([], "rong.txt", { type: "text/plain" }));
    expect((await call(`/api/notes/${note.id}/attachments`, { method: "POST", body: empty })).status).toBe(400);

    const form = new FormData();
    form.append("file", new File(["x"], "x.txt", { type: "text/plain" }));
    expect((await call("/api/notes/9999/attachments", { method: "POST", body: form })).status).toBe(404);
  });
});

describe("nhập dữ liệu cũ", () => {
  test("schema 2 chuyển nội dung thuần thành HTML an toàn", async () => {
    const response = await call(
      "/api/import",
      send("POST", {
        schemaVersion: 2,
        notes: [
          {
            title: "Ghi chú cũ",
            body: "<b>không phải html</b>\nDòng 2",
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    );
    expect(response.status).toBe(200);
    const report = (await response.json()) as { added: number };
    expect(report.added).toBe(1);

    const note = store.listAllNotes()[0]!;
    expect(note.body).toContain("&lt;b&gt;");
    expect(note.body).not.toContain("<b>");
    expect(note.bodyText).toContain("<b>không phải html</b>");
    expect(note.dueAt).toBeNull();
    expect(note.attachments).toEqual([]);
  });
});
