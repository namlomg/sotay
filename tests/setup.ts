import { readdirSync, rmSync } from "node:fs";

const DATA_DIR = "data";

let entries: string[] = [];
try {
  entries = readdirSync(DATA_DIR);
} catch {
  entries = [];
}

for (const name of entries) {
  if (/^test-.*\.db(-wal|-shm)?$/.test(name)) {
    try {
      rmSync(`${DATA_DIR}/${name}`, { force: true });
    } catch {
      // tệp còn bị khoá bởi tiến trình khác, bỏ qua
    }
  }
}

let attachmentEntries: string[] = [];
try {
  attachmentEntries = readdirSync(`${DATA_DIR}/attachments`);
} catch {
  attachmentEntries = [];
}

for (const name of attachmentEntries) {
  if (/^test-/.test(name)) {
    try {
      rmSync(`${DATA_DIR}/attachments/${name}`, { recursive: true, force: true });
    } catch {
      // thư mục còn bị khoá, bỏ qua
    }
  }
}

process.env["DB_PATH"] = `${DATA_DIR}/test-${process.pid}.db`;
process.env["SOTAY_VAULT_KEY"] = "test-vault-key";
