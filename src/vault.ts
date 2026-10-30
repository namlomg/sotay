import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const secret = Bun.env["SOTAY_VAULT_KEY"] ?? "";
const key = secret ? createHash("sha256").update(secret).digest() : null;
const PREFIX = "vault:v1:";

export function vaultReady(): boolean {
  return key !== null;
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function encryptText(value: string): string {
  if (!key) throw new Error("Chưa đặt SOTAY_VAULT_KEY nên không bật được kho mã hoá");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = cipher.update(value, "utf8", "base64") + cipher.final("base64");
  const tag = cipher.getAuthTag().toString("base64");
  return `${PREFIX}${iv.toString("base64")}:${tag}:${encrypted}`;
}

export function decryptText(value: string): string {
  if (!isEncrypted(value)) return value;
  if (!key) throw new Error("Không có SOTAY_VAULT_KEY để mở kho");
  const payload = value.slice(PREFIX.length).split(":");
  if (payload.length !== 3) throw new Error("Dữ liệu kho không hợp lệ");
  const [iv, tag, encrypted] = payload;
  const decode = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  const decipher = createDecipheriv("aes-256-gcm", key, decode(iv!));
  decipher.setAuthTag(decode(tag!));
  return decipher.update(encrypted!, "base64", "utf8") + decipher.final("utf8");
}
