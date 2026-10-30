import type { Attachment, Note, TagCount } from "./types.ts";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return dateFormatter.format(date).replace(",", "");
}

export function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function renderPreview(note: Note): string {
  if (note.snippet) {
    return escapeHtml(note.snippet).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
  }
  const flat = note.bodyText.replace(/\s+/g, " ").trim();
  return escapeHtml(flat.slice(0, 160));
}

function isImageAttachment(file: Attachment): boolean {
  return file.mime.startsWith("image/") && file.mime !== "image/svg+xml";
}

function renderGallery(note: Note): string {
  const images = note.attachments.filter(isImageAttachment);
  if (images.length === 0) return "";

  const visible = images.slice(0, 4);
  const extra = images.length - visible.length;
  return `<div class="note-gallery">
    ${visible
      .map(
        (file) => `<a class="note-thumb" href="/api/attachments/${file.id}" target="_blank" rel="noopener" title="${escapeHtml(file.name)}"><img src="/api/attachments/${file.id}" alt="${escapeHtml(file.name)}" loading="lazy"></a>`,
      )
      .join("")}
    ${extra > 0 ? `<span class="note-thumb-more">+${extra}</span>` : ""}
  </div>`;
}

export function renderNoteItem(note: Note): string {
  const title = note.title.trim() || "Chưa đặt tên";
  const preview = renderPreview(note);
  const isTrash = note.deletedAt !== null;
  const isArchived = note.archivedAt !== null && !isTrash;
  const tags = note.tags
    .map((tag) => `<span class="tag">#${escapeHtml(tag)}</span>`)
    .join("");

  const check = isTrash || isArchived
    ? ""
    : `<button class="check${note.done ? " on" : ""}" data-act="toggle" aria-pressed="${note.done}" aria-label="Đánh dấu xong"></button>`;

  const main = isTrash
    ? `<div class="note-main">`
    : `<div class="note-main" data-act="open" role="button" tabindex="0">`;

  const actions = isTrash
    ? `<button class="icon-btn" data-act="restore" aria-label="Khôi phục ghi chú" title="Khôi phục">&#8635;</button>
    <button class="icon-btn danger" data-act="purge" aria-label="Xoá vĩnh viễn" title="Xoá vĩnh viễn">&#10005;</button>`
    : isArchived
      ? `<button class="icon-btn" data-act="unarchive" aria-label="Bỏ lưu trữ" title="Bỏ lưu trữ">&#8635;</button>
    <button class="icon-btn danger" data-act="delete" aria-label="Xoá ghi chú" title="Xoá">&#10005;</button>`
      : `<button class="icon-btn" data-act="pin" aria-label="Ghim ghi chú" title="${note.pinned ? "Bỏ ghim" : "Ghim"}">${note.pinned ? "&#9733;" : "&#9734;"}</button>
    <button class="icon-btn" data-act="archive" aria-label="Lưu trữ ghi chú" title="Lưu trữ">&#8615;</button>
    <button class="icon-btn danger" data-act="delete" aria-label="Xoá ghi chú" title="Xoá">&#10005;</button>`;

  const meta = isTrash
    ? `<span class="trash-badge">ĐÃ XOÁ</span>${note.deletedAt ? `<time datetime="${escapeHtml(note.deletedAt)}">${formatDate(note.deletedAt)}</time>` : ""}`
    : isArchived
      ? `<span class="archive-badge">LƯU TRỮ</span>${note.archivedAt ? `<time datetime="${escapeHtml(note.archivedAt)}">${formatDate(note.archivedAt)}</time>` : ""}`
      : `<time datetime="${escapeHtml(note.updatedAt)}">${formatDate(note.updatedAt)}</time>`;

  const due =
    note.dueAt && !isTrash && !isArchived
      ? `<span class="due-badge${!note.done && new Date(note.dueAt).getTime() < Date.now() ? " is-overdue" : ""}">HẠN ${formatDate(note.dueAt)}</span>`
      : "";
  const files =
    note.attachments.length > 0 && !isTrash
      ? `<span class="file-badge">TỆP ${note.attachments.length}</span>`
      : "";
  const gallery = isTrash ? "" : renderGallery(note);

  return `<li class="note${note.done ? " is-done" : ""}${note.pinned ? " is-pinned" : ""}${isTrash ? " is-deleted" : ""}${isArchived ? " is-archived" : ""}" data-id="${note.id}">
  ${check}
  ${main}
    <div class="note-top">
      <h3 class="note-title">${escapeHtml(title)}</h3>
      ${note.pinned && !isTrash ? `<span class="pin-badge">GHIM</span>` : ""}
    </div>
    ${preview ? `<p class="note-body">${preview}</p>` : ""}
    ${gallery}
    <div class="note-meta">
      ${tags}
      ${due}
      ${files}
      ${meta}
    </div>
  </div>
  <div class="note-actions">${actions}</div>
</li>`;
}

export function renderTagPill(tag: TagCount, active: boolean): string {
  return `<button class="tag-pill${active ? " is-active" : ""}" data-tag="${escapeHtml(tag.name)}" type="button">
  <span class="tag-name">#${escapeHtml(tag.name)}</span>
  <span class="tag-count">${tag.count}</span>
</button>`;
}

export function renderEmpty(filter: string, query: string): string {
  if (query) return `Không có ghi chú nào khớp &ldquo;${escapeHtml(query)}&rdquo;.`;
  if (filter === "active") return "Không còn gì đang làm. Hộp thư trống.";
  if (filter === "done") return "Chưa có ghi chú nào được đánh dấu xong.";
  if (filter === "archived") return "Chưa có ghi chú nào được lưu trữ.";
  if (filter === "trash") return "Thùng rác trống. Ghi chú đã xoá được giữ 30 ngày.";
  return "Chưa có ghi chú. Nhấn Ctrl+N hoặc bấm GHI CHÚ MỚI.";
}
