process.env.DB_PATH ??= "data/demo.db";

const store = await import("../src/db.ts");
const { seedDemo } = await import("./seed.ts");
const { Database } = await import("bun:sqlite");

const raw = new Database(store.DB_PATH);
const existing = raw.query<{ total: number }>("SELECT COUNT(*) AS total FROM notes").get()?.total ?? 0;
raw.close();

if (existing === 0) {
  const { alive, trash } = seedDemo(store);
  console.log(`Đã seed ${alive} ghi chú sống + ${trash} ghi chú trong thùng rác.`);
} else {
  console.log(`Giữ nguyên dữ liệu demo hiện có (${existing} ghi chú). Muốn seed lại: bun run seed`);
}

const { buildClient } = await import("../src/build-client.ts");
await buildClient();

const { start } = await import("../src/server.ts");
start(Number(Bun.env.PORT ?? 3124));
