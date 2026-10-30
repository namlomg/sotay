import { watch } from "node:fs";
import { buildClient } from "../src/build-client.ts";

const server = Bun.spawn(["bun", "--watch", "src/server.ts"], {
  stdio: ["inherit", "inherit", "inherit"],
  env: process.env,
});

let timer: ReturnType<typeof setTimeout> | undefined;

const watcher = watch("src/client", { recursive: true }, () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    buildClient().catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
    });
  }, 120);
});

function shutdown(): void {
  watcher.close();
  server.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await server.exited;
