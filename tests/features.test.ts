import { beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import * as store from "../src/db.ts";
import { handleRequest } from "../src/server.ts";

beforeEach(() => {
  store.wipeAll();
});

function call(path: string, init?: RequestInit): Promise<Response> {
  return handleRequest(new Request(`http://127.0.0.1${path}`, init));
}

describe("tính năng mới", () => {
  test("wiki links và backlinks", () => {
    const target = store.createNote({ title: "Mục tiêu", body: "<p>đích đến</p>" });
    const source = store.createNote({ title: "Kế hoạch", body: "<p>Xem [[Mục tiêu]]</p>" });
    const links = store.noteLinks(source.id);
    expect(links.outgoing).toContainEqual({ title: "Mục tiêu", id: target.id });
    expect(store.noteLinks(target.id).backlinks).toContainEqual({ id: source.id, title: "Kế hoạch" });
  });

  test("checklist và bảng việc", () => {
    const note = store.createNote({
      title: "Việc",
      body: '<ul class="checklist"><li data-check="false">Mua sữa</li><li data-check="true">Đã xong</li></ul>',
    });
    const tasks = store.listTasks();
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ noteId: note.id, index: 0, text: "Mua sữa", done: false });
    expect(tasks[1]?.done).toBe(true);

    const updated = store.toggleTask(note.id, 0, true);
    expect(updated?.bodyText).toContain("Mua sữa");
    expect(store.listTasks()[0]?.done).toBe(true);
  });

  test("nhật ký trong ngày chỉ tạo một lần", () => {
    const first = store.dailyNote();
    const second = store.dailyNote();
    expect(first.id).toBe(second.id);
    expect(first.title).toStartWith("Nhật ký");
    expect(first.tags).toContain("nhật ký");
  });

  test("khoá ghi chú mã hoá tiêu đề/nội dung ở database", () => {
    const note = store.createNote({ title: "Bí mật", body: "<p>Nội dung riêng tư</p>", vault: true });
    expect(note.vault).toBe(true);
    expect(note.title).toBe("Bí mật");
    expect(note.body).toContain("Nội dung riêng tư");
    expect(store.listNotes({ q: "mật" })).toHaveLength(0);

    const raw = new Database(process.env["DB_PATH"]!).query<{ title: string; body: string; vault: number }>(
      "SELECT title, body, vault FROM notes WHERE id = ?",
    ).get(note.id);
    expect(raw?.vault).toBe(1);
    expect(raw?.title).toStartWith("vault:v1:");
    expect(raw?.body).toStartWith("vault:v1:");

    const versions = store.listVersions(note.id);
    expect(versions[0]?.vault).toBe(true);
    expect(versions[0]?.title).toBe("Bí mật");
  });

  test("chia sẻ qua PWA Share Target tạo ghi chú", async () => {
    const form = new FormData();
    form.set("title", "Từ điện thoại");
    form.set("text", "Nội dung chia sẻ");
    form.set("url", "https://example.com");
    form.set("files", new File(["xin chào"], "chia-se.txt", { type: "text/plain" }));

    const response = await call("/share", { method: "POST", body: form });
    expect(response.status).toBe(303);
    const note = store.listNotes({ q: "chia" })[0];
    expect(note?.title).toBe("Từ điện thoại");
    expect(note?.attachments[0]?.name).toBe("chia-se.txt");
  });

  test("manifest, service worker, vault và plugin có endpoint", async () => {
    for (const path of ["/manifest.webmanifest", "/sw.js", "/icon.svg"]) {
      const response = await call(path);
      expect(response.status).toBe(200);
    }
    const vault = (await (await call("/api/vault")).json()) as { ready: boolean };
    expect(vault.ready).toBe(true);
    const plugins = (await (await call("/api/plugins")).json()) as { plugins: string[]; errors: string[] };
    expect(Array.isArray(plugins.plugins)).toBe(true);
    expect(Array.isArray(plugins.errors)).toBe(true);
  });
});
