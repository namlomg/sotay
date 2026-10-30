import { escapeHtml, parseTags, renderNoteItem, renderTagPill } from "../shared/render.ts";
import { sanitizeHtml } from "../shared/html.ts";
import type { Attachment, Filter, Note, NoteInput, Sort, Stats, TagCount } from "../shared/types.ts";

type Boot = {
  notes: Note[];
  tags: TagCount[];
  stats: Stats;
  filter: Filter;
  q: string;
  tag: string | null;
  sort: Sort;
};

type PendingAction = { kind: "delete" | "purge"; note: Note };

type Store = Boot & {
  editing: Note | null;
  doneDraft: boolean;
  pendingAction: PendingAction | null;
};

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const dom = {
  win: el<HTMLDivElement>("win"),
  search: el<HTMLInputElement>("search"),
  sort: el<HTMLSelectElement>("sort"),
  noteList: el<HTMLUListElement>("note-list"),
  empty: el<HTMLDivElement>("empty"),
  tagList: el<HTMLDivElement>("tag-list"),
  sideStats: el<HTMLDivElement>("side-stats"),
  sbFilter: el<HTMLSpanElement>("sb-filter"),
  sbCount: el<HTMLSpanElement>("sb-count"),
  sbClock: el<HTMLSpanElement>("sb-clock"),
  overlay: el<HTMLDivElement>("overlay"),
  editor: el<HTMLElement>("editor"),
  edHeading: el<HTMLDivElement>("ed-heading"),
  edTitle: el<HTMLInputElement>("ed-title"),
  edBody: el<HTMLDivElement>("ed-body"),
  edSize: el<HTMLSelectElement>("ed-size"),
  edTags: el<HTMLInputElement>("ed-tags"),
  edDone: el<HTMLButtonElement>("ed-done"),
  edDue: el<HTMLInputElement>("ed-due"),
  edDueClear: el<HTMLButtonElement>("ed-due-clear"),
  edAttachments: el<HTMLDivElement>("ed-attachments"),
  edAttach: el<HTMLButtonElement>("ed-attach"),
  edFile: el<HTMLInputElement>("ed-file"),
  edStatus: el<HTMLSpanElement>("ed-status"),
  edNotify: el<HTMLButtonElement>("ed-notify"),
  edSave: el<HTMLButtonElement>("ed-save"),
  edDelete: el<HTMLButtonElement>("ed-delete"),
  confirmBox: el<HTMLElement>("confirm"),
  cfText: el<HTMLParagraphElement>("cf-text"),
  cfOk: el<HTMLButtonElement>("cf-ok"),
  cfCancel: el<HTMLButtonElement>("cf-cancel"),
  importFile: el<HTMLInputElement>("import-file"),
  toasts: el<HTMLDivElement>("toasts"),
};

const bootRaw = document.getElementById("boot")?.textContent ?? "{}";
const boot = JSON.parse(bootRaw) as Partial<Boot>;

const store: Store = {
  notes: boot.notes ?? [],
  tags: boot.tags ?? [],
  stats: boot.stats ?? { total: 0, active: 0, done: 0, archived: 0, trash: 0 },
  filter: boot.filter ?? "all",
  q: boot.q ?? "",
  tag: boot.tag ?? null,
  sort: boot.sort ?? "pinned",
  editing: null,
  doneDraft: false,
  pendingAction: null,
};

const JSON_HEADERS = { "content-type": "application/json" };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `Yêu cầu thất bại (${response.status})`);
  return payload as T;
}

function clockLabel(): string {
  return new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function filterLabel(filter: Filter): string {
  if (filter === "active") return "ĐANG LÀM";
  if (filter === "done") return "XONG";
  if (filter === "archived") return "LƯU TRỮ";
  if (filter === "trash") return "THÙNG RÁC";
  return "TẤT CẢ";
}

function tickClock(): void {
  dom.sbClock.textContent = clockLabel();
}

function render(): void {
  dom.noteList.innerHTML = store.notes.map(renderNoteItem).join("");
  dom.empty.hidden = store.notes.length > 0;
  dom.empty.innerHTML = emptyMessage();
  dom.tagList.innerHTML = store.tags.length
    ? store.tags.map((tag) => renderTagPill(tag, store.tag === tag.name)).join("")
    : `<p class="side-empty">chưa có thẻ</p>`;
  dom.tagList
    .querySelector<HTMLElement>(".tag-pill.is-active")
    ?.scrollIntoView({ block: "nearest", inline: "center" });
  dom.sideStats.innerHTML = `<span><b>${store.stats.total}</b> tổng</span><span><b>${store.stats.active}</b> đang làm</span><span><b>${store.stats.done}</b> xong</span><span><b>${store.stats.archived}</b> lưu trữ</span><span><b>${store.stats.trash}</b> thùng rác</span>`;
  dom.sbFilter.textContent = store.tag ? `#${store.tag}` : filterLabel(store.filter);
  dom.sbCount.textContent = `${store.notes.length} HIỂN THỊ / ${store.stats.total} TỔNG`;
  dom.sort.value = store.sort;

  for (const tab of dom.win.querySelectorAll<HTMLButtonElement>(".tab")) {
    const active = tab.dataset.filter === store.filter;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  }

  const params = new URLSearchParams();
  if (store.filter !== "all") params.set("filter", store.filter);
  if (store.q) params.set("q", store.q);
  if (store.tag) params.set("tag", store.tag);
  if (store.sort !== "pinned") params.set("sort", store.sort);
  const query = params.toString();
  history.replaceState(null, "", query ? `/?${query}` : "/");
}

function emptyMessage(): string {
  if (store.q) return `Không có ghi chú nào khớp &ldquo;${escapeHtml(store.q)}&rdquo;.`;
  if (store.filter === "active") return "Không còn gì đang làm. Hộp thư trống.";
  if (store.filter === "done") return "Chưa có ghi chú nào được đánh dấu xong.";
  if (store.filter === "archived") return "Chưa có ghi chú nào được lưu trữ.";
  if (store.filter === "trash") return "Thùng rác trống. Ghi chú đã xoá được giữ 30 ngày.";
  return "Chưa có ghi chú. Nhấn Ctrl+N hoặc bấm GHI CHÚ MỚI.";
}

async function refresh(): Promise<void> {
  const params = new URLSearchParams();
  params.set("filter", store.filter);
  params.set("sort", store.sort);
  if (store.q) params.set("q", store.q);
  if (store.tag) params.set("tag", store.tag);

  const data = await api<
    Pick<Store, "notes" | "tags" | "stats"> & { filter: Filter; q: string; tag: string | null; sort: Sort }
  >(`/api/notes?${params.toString()}`);
  store.notes = data.notes;
  store.tags = data.tags;
  store.stats = data.stats;
  render();
}

type ToastAction = { label: string; run: () => void };

function toast(message: string, kind: "info" | "error" = "info", action?: ToastAction, duration = 3000): void {
  const node = document.createElement("div");
  node.className = `toast${kind === "error" ? " error" : ""}`;

  const text = document.createElement("span");
  text.className = "toast-text";
  text.textContent = message;
  node.appendChild(text);

  let hideTimer = 0;
  let removeTimer = 0;

  const dismiss = () => {
    window.clearTimeout(hideTimer);
    window.clearTimeout(removeTimer);
    node.classList.add("leaving");
    removeTimer = window.setTimeout(() => node.remove(), 320);
  };

  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      action.run();
      dismiss();
    });
    node.appendChild(button);
  }

  dom.toasts.appendChild(node);
  hideTimer = window.setTimeout(dismiss, duration);
}

function showModal(node: HTMLElement): void {
  dom.overlay.hidden = false;
  node.hidden = false;
  document.body.classList.add("modal-open");
}

function hideModals(): void {
  dom.overlay.hidden = true;
  dom.editor.hidden = true;
  dom.confirmBox.hidden = true;
  document.body.classList.remove("modal-open");
}

function setDoneDraft(value: boolean): void {
  store.doneDraft = value;
  dom.edDone.classList.toggle("on", value);
  dom.edDone.setAttribute("aria-pressed", String(value));
}

function setStatus(text: string, kind: "idle" | "error" = "idle"): void {
  dom.edStatus.textContent = text;
  dom.edStatus.classList.toggle("is-error", kind === "error");
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(file: Attachment): boolean {
  return file.mime.startsWith("image/") && file.mime !== "image/svg+xml";
}

function isVideo(file: Attachment): boolean {
  return file.mime.startsWith("video/");
}

function isAudio(file: Attachment): boolean {
  return file.mime.startsWith("audio/");
}

function attachmentActions(file: Attachment): string {
  const name = escapeHtml(file.name);
  return `<a class="attachment-download" href="/api/attachments/${file.id}?download=1">TẢI</a>
    <button class="icon-btn danger" type="button" data-attachment-delete="${file.id}" aria-label="Xoá tệp ${name}" title="Xoá tệp">&#10005;</button>`;
}

function attachmentInfo(file: Attachment): string {
  return `<div class="attachment-info">
    <a class="attachment-name" href="/api/attachments/${file.id}" target="_blank" rel="noopener" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</a>
    <div class="attachment-sub">
      <span class="attachment-size">${formatBytes(file.size)}</span>
      ${attachmentActions(file)}
    </div>
  </div>`;
}

function renderAttachment(file: Attachment): string {
  const name = escapeHtml(file.name);

  if (isImage(file)) {
    return `<div class="attachment attachment-card image-card" data-attachment-id="${file.id}">
      <a class="attachment-preview" href="/api/attachments/${file.id}" target="_blank" rel="noopener">
        <img class="attachment-image" src="/api/attachments/${file.id}" alt="${name}" loading="lazy">
      </a>
      ${attachmentInfo(file)}
    </div>`;
  }

  if (isVideo(file)) {
    return `<div class="attachment attachment-card video-card" data-attachment-id="${file.id}">
      <video class="attachment-video" controls preload="metadata" src="/api/attachments/${file.id}"></video>
      ${attachmentInfo(file)}
    </div>`;
  }

  if (isAudio(file)) {
    return `<div class="attachment attachment-card audio-card" data-attachment-id="${file.id}">
      <audio class="attachment-audio" controls preload="metadata" src="/api/attachments/${file.id}"></audio>
      ${attachmentInfo(file)}
    </div>`;
  }

  return `<div class="attachment" data-attachment-id="${file.id}">
    <a class="attachment-name" href="/api/attachments/${file.id}" target="_blank" rel="noopener">${name}</a>
    <span class="attachment-size">${formatBytes(file.size)}</span>
    ${attachmentActions(file)}
  </div>`;
}

function renderAttachments(): void {
  const attachments = store.editing?.attachments ?? [];
  if (attachments.length === 0) {
    dom.edAttachments.innerHTML = `<p class="attach-empty">Chưa có tệp đính kèm. Kéo thả hoặc dán ảnh vào đây.</p>`;
    return;
  }

  dom.edAttachments.innerHTML = attachments.map(renderAttachment).join("");
}

type StoredDraft = NoteInput & { at: number; baseUpdatedAt: string | null };

const DRAFT_PREFIX = "retro-notes-draft:";

function draftKey(id: number | "new" | null = store.editing?.id ?? "new"): string {
  return `${DRAFT_PREFIX}${id ?? "new"}`;
}

function loadDraft(id: number | null): StoredDraft | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(draftKey(id)) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as StoredDraft;
  } catch {
    return null;
  }
}

function clearDraft(id?: number | "new" | null): void {
  try {
    if (id === undefined) {
      localStorage.removeItem(draftKey());
    } else {
      localStorage.removeItem(draftKey(id));
    }
  } catch {
    // Trình duyệt có thể chặn localStorage.
  }
}

function saveDraftNow(): void {
  if (dom.editor.hidden) return;
  const data = draft();
  const hasContent =
    Boolean(data.title?.trim() || data.body?.trim() || data.tags?.length || data.dueAt) || Boolean(store.editing);
  if (!hasContent) {
    clearDraft("new");
    return;
  }
  const record: StoredDraft = {
    ...data,
    at: Date.now(),
    baseUpdatedAt: store.editing?.updatedAt ?? null,
  };
  try {
    localStorage.setItem(draftKey(), JSON.stringify(record));
  } catch {
    // Bỏ qua khi localStorage đầy hoặc bị chặn.
  }
}

function applyDraft(draft: StoredDraft): void {
  dom.edTitle.value = draft.title ?? "";
  dom.edBody.innerHTML = sanitizeHtml(draft.body ?? "");
  dom.edTags.value = (draft.tags ?? []).join(", ");
  setDoneDraft(draft.done ?? false);
  dom.edDue.value = toLocalInput(draft.dueAt ?? null);
  setStatus("ĐÃ KHÔI PHỤC NHÁP");
  scheduleSave(0);
}

function offerDraft(note: Note | null): void {
  const saved = loadDraft(note?.id ?? null);
  if (!saved) return;
  if (note && saved.at <= Date.parse(note.updatedAt)) {
    clearDraft(note.id);
    return;
  }
  const hasContent = Boolean(saved.title?.trim() || saved.body?.trim() || saved.tags?.length || saved.dueAt);
  if (!hasContent) {
    clearDraft(note?.id ?? null);
    return;
  }
  toast("Có bản nháp chưa lưu cho ghi chú này", "info", { label: "KHÔI PHỤC", run: () => applyDraft(saved) }, 10_000);
}

function syncNotifyButton(): void {
  const supported = "Notification" in window;
  dom.edNotify.hidden = !supported || Notification.permission === "granted";
  dom.edNotify.disabled = supported && Notification.permission === "denied";
  dom.edNotify.textContent = supported && Notification.permission === "denied" ? "THÔNG BÁO ĐÃ TẮT" : "BẬT THÔNG BÁO";
}

function openEditor(note: Note | null): void {
  store.editing = note;
  dom.edTitle.value = note?.title ?? "";
  dom.edBody.innerHTML = sanitizeHtml(note?.body ?? "");
  dom.edTags.value = note ? note.tags.join(", ") : "";
  dom.edDue.value = toLocalInput(note?.dueAt ?? null);
  setDoneDraft(note?.done ?? false);
  dom.edHeading.textContent = note ? "SỬA GHI CHÚ" : "GHI CHÚ MỚI";
  dom.edDelete.hidden = !note;
  renderAttachments();
  syncNotifyButton();
  setStatus(note ? "SẴN SÀNG" : "MỚI");
  showModal(dom.editor);
  offerDraft(note);
  window.requestAnimationFrame(() => (note ? dom.edBody : dom.edTitle).focus());
}

function draft(): NoteInput {
  return {
    title: dom.edTitle.value,
    body: dom.edBody.textContent?.trim() ? dom.edBody.innerHTML : "",
    tags: parseTags(dom.edTags.value),
    done: store.doneDraft,
    dueAt: fromLocalInput(dom.edDue.value),
  };
}

let saveTimer: number | undefined;
let saveChain: Promise<void> = Promise.resolve();
let lastSavedClock = "";
let lastSaveFailed = false;

function scheduleSave(delay = 700): void {
  window.clearTimeout(saveTimer);
  saveDraftNow();
  setStatus("ĐANG SỬA");
  saveTimer = window.setTimeout(() => {
    void flush();
  }, delay);
}

function flush(): Promise<void> {
  window.clearTimeout(saveTimer);
  saveChain = saveChain.then(persist, persist);
  return saveChain;
}

async function persist(): Promise<void> {
  if (dom.editor.hidden) return;
  lastSaveFailed = false;

  const data = draft();
  const isEmpty = !data.title?.trim() && !data.body?.trim() && (data.tags?.length ?? 0) === 0;
  if (!store.editing && isEmpty) {
    setStatus("MỚI");
    return;
  }

  setStatus("ĐANG LƯU…");

  try {
    const result = store.editing
      ? await api<{ note: Note }>(`/api/notes/${store.editing.id}`, {
          method: "PATCH",
          headers: JSON_HEADERS,
          body: JSON.stringify(data),
        })
      : await api<{ note: Note }>("/api/notes", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify(data),
        });

    store.editing = result.note;
    dom.edDelete.hidden = false;
    dom.edHeading.textContent = "SỬA GHI CHÚ";
    clearDraft(result.note.id);
    clearDraft("new");
    lastSavedClock = clockLabel();
    setStatus(`ĐÃ LƯU ${lastSavedClock}`);
    await refresh();
    if (result.note.dueAt) void checkReminders().catch(() => undefined);
  } catch (error) {
    lastSaveFailed = true;
    setStatus("LƯU LỖI", "error");
    toast(error instanceof Error ? error.message : "Lưu thất bại", "error");
  }
}

async function closeEditor(): Promise<void> {
  const wasEmpty = !store.editing;
  await flush();
  if (wasEmpty && store.editing) toast("Đã lưu ghi chú");
  if (!store.editing && !lastSaveFailed) clearDraft("new");
  store.editing = null;
  hideModals();
}

function askDelete(note: Note): void {
  store.pendingAction = { kind: "delete", note };
  const label = note.title.trim() || "Chưa đặt tên";
  dom.cfText.textContent = `Chuyển “${label}” vào thùng rác? Có thể hoàn tác trong 10 giây.`;
  showModal(dom.confirmBox);
}

function askPurge(note: Note): void {
  store.pendingAction = { kind: "purge", note };
  const label = note.title.trim() || "Chưa đặt tên";
  dom.cfText.textContent = `Xoá vĩnh viễn “${label}”? Không thể hoàn tác.`;
  showModal(dom.confirmBox);
}

async function restoreNote(id: number): Promise<void> {
  try {
    await api(`/api/notes/${id}/restore`, { method: "POST" });
    await refresh();
    toast("Đã khôi phục ghi chú");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Khôi phục thất bại", "error");
  }
}

async function archiveNote(note: Note): Promise<void> {
  try {
    await api(`/api/notes/${note.id}/archive`, { method: "POST" });
    await refresh();
    toast("Đã lưu trữ ghi chú", "info", { label: "BỎ LƯU", run: () => void unarchiveNote(note.id) }, 6000);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Lưu trữ thất bại", "error");
  }
}

async function unarchiveNote(id: number): Promise<void> {
  try {
    await api(`/api/notes/${id}/unarchive`, { method: "POST" });
    await refresh();
    toast("Đã bỏ lưu trữ");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Bỏ lưu trữ thất bại", "error");
  }
}

async function confirmAction(): Promise<void> {
  const action = store.pendingAction;
  store.pendingAction = null;
  hideModals();
  if (!action) return;

  const { kind, note } = action;
  if (kind === "delete" && store.editing?.id === note.id) {
    store.editing = null;
  }

  try {
    if (kind === "delete") {
      await api(`/api/notes/${note.id}`, { method: "DELETE" });
      clearDraft(note.id);
      await refresh();
      toast("Đã chuyển vào thùng rác", "info", { label: "HOÀN TÁC", run: () => void restoreNote(note.id) }, 10_000);
    } else {
      await api(`/api/notes/${note.id}/purge`, { method: "DELETE" });
      clearDraft(note.id);
      await refresh();
      toast("Đã xoá vĩnh viễn");
    }
  } catch (error) {
    toast(error instanceof Error ? error.message : kind === "delete" ? "Xoá thất bại" : "Xoá vĩnh viễn thất bại", "error");
  }
}

async function toggleField(note: Note, field: "done" | "pinned"): Promise<void> {
  if (note.deletedAt) return;
  try {
    await api(`/api/notes/${note.id}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ [field]: !note[field] }),
    });
    await refresh();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Cập nhật thất bại", "error");
  }
}

let searchTimer: number | undefined;

dom.search.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    store.q = dom.search.value.trim();
    void refresh().catch((error: unknown) => toast(error instanceof Error ? error.message : "Tìm kiếm thất bại", "error"));
  }, 220);
});

dom.search.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    dom.search.value = "";
    store.q = "";
    void refresh();
  }
});

dom.noteList.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.closest("a")) return;
  const actionEl = target.closest<HTMLElement>("[data-act]");
  const item = target.closest<HTMLElement>(".note");
  if (!actionEl || !item) return;

  const note = store.notes.find((candidate) => candidate.id === Number(item.dataset.id));
  if (!note) return;

  switch (actionEl.dataset.act) {
    case "toggle":
      void toggleField(note, "done");
      break;
    case "pin":
      void toggleField(note, "pinned");
      break;
    case "delete":
      askDelete(note);
      break;
    case "restore":
      void restoreNote(note.id);
      break;
    case "archive":
      void archiveNote(note);
      break;
    case "unarchive":
      void unarchiveNote(note.id);
      break;
    case "purge":
      askPurge(note);
      break;
    case "open":
      if (!note.deletedAt) openEditor(note);
      break;
  }
});

dom.noteList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target as HTMLElement;
  if (!target.classList.contains("note-main")) return;
  event.preventDefault();
  const item = target.closest<HTMLElement>(".note");
  const note = store.notes.find((candidate) => candidate.id === Number(item?.dataset.id));
  if (note && !note.deletedAt) openEditor(note);
});

dom.win.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const actionEl = target.closest<HTMLElement>("[data-act]");
  if (!actionEl) return;

  if (actionEl.dataset.act === "new") {
    openEditor(null);
    return;
  }

  if (actionEl.dataset.act === "import") {
    dom.importFile.click();
    return;
  }

  if (actionEl.dataset.act === "chrome") {
    toast("Cửa sổ này gắn chặt vào trình duyệt.");
  }
});

dom.win.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const tab = target.closest<HTMLButtonElement>(".tab");
  if (tab?.dataset.filter) {
    store.filter = tab.dataset.filter as Filter;
    void refresh();
    return;
  }

  const tagPill = target.closest<HTMLButtonElement>(".tag-pill");
  if (tagPill?.dataset.tag) {
    store.tag = store.tag === tagPill.dataset.tag ? null : tagPill.dataset.tag;
    void refresh();
  }
});

dom.sort.addEventListener("change", () => {
  store.sort = dom.sort.value as Sort;
  void refresh().catch((error: unknown) => toast(error instanceof Error ? error.message : "Sắp xếp thất bại", "error"));
});

for (const input of [dom.edTitle, dom.edBody, dom.edTags]) {
  input.addEventListener("input", () => scheduleSave());
}

let savedRange: Range | null = null;
document.addEventListener("selectionchange", () => {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0 && dom.edBody.contains(selection.anchorNode)) {
    savedRange = selection.getRangeAt(0).cloneRange();
  }
});

function runCommand(command: string, value?: string): void {
  dom.edBody.focus();
  if (savedRange) {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(savedRange);
  }
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand(command, false, value);
  scheduleSave();
}

const tools = dom.editor.querySelector(".editor-tools");
tools?.addEventListener("mousedown", (event) => {
  if ((event.target as HTMLElement).closest("button.tool")) event.preventDefault();
});
tools?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-cmd]");
  if (!button?.dataset.cmd) return;
  runCommand(button.dataset.cmd, button.dataset.value);
});

dom.edSize.addEventListener("change", () => {
  if (dom.edSize.value) runCommand("fontSize", dom.edSize.value);
  dom.edSize.value = "";
});

dom.edBody.addEventListener("paste", (event) => {
  const files = Array.from(event.clipboardData?.files ?? []);
  if (files.length > 0) {
    event.preventDefault();
    void uploadFiles(
      files.map((file, index) => {
        if (file.name) return file;
        const extension = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
        return new File([file], `clipboard-${Date.now()}-${index}.${extension}`, { type: file.type });
      }),
    );
    return;
  }

  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (!text) return;
  event.preventDefault();
  document.execCommand("insertText", false, text);
  scheduleSave();
});

dom.editor.addEventListener("dragenter", (event) => {
  if (event.dataTransfer?.types.includes("Files")) {
    event.preventDefault();
    dom.editor.classList.add("is-dragging");
  }
});
dom.editor.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
dom.editor.addEventListener("dragleave", (event) => {
  const next = event.relatedTarget as Node | null;
  if (!next || !dom.editor.contains(next)) dom.editor.classList.remove("is-dragging");
});
dom.editor.addEventListener("drop", (event) => {
  event.preventDefault();
  dom.editor.classList.remove("is-dragging");
  const files = Array.from(event.dataTransfer?.files ?? []);
  void uploadFiles(files);
});

dom.edDue.addEventListener("change", () => scheduleSave(0));
dom.edDueClear.addEventListener("click", () => {
  dom.edDue.value = "";
  scheduleSave(0);
});

dom.edNotify.addEventListener("click", () => {
  if (!("Notification" in window)) return;
  void Notification.requestPermission().then(() => {
    syncNotifyButton();
    if (Notification.permission === "granted") {
      toast("Đã bật thông báo đến hạn");
      void checkReminders().catch(() => undefined);
    }
  });
});

async function uploadFiles(files: File[]): Promise<void> {
  if (files.length === 0) return;
  if (!store.editing) await flush();
  const note = store.editing;
  if (!note) {
    toast("Hãy nhập nội dung ghi chú trước khi đính kèm tệp", "error");
    return;
  }

  for (const file of files) {
    if (file.size > 100 * 1024 * 1024) {
      toast(`${file.name} vượt quá 100 MB`, "error");
      continue;
    }
    const form = new FormData();
    form.append("file", file);
    setStatus(`ĐANG TẢI ${file.name.toUpperCase()}…`);
    try {
      const result = await api<{ attachment: Attachment }>(`/api/notes/${note.id}/attachments`, {
        method: "POST",
        body: form,
      });
      note.attachments = [...note.attachments, result.attachment];
      renderAttachments();
      await refresh();
      setStatus("ĐÃ TẢI TỆP");
    } catch (error) {
      setStatus("TẢI TỆP LỖI", "error");
      toast(error instanceof Error ? error.message : `Không tải được ${file.name}`, "error");
    }
  }
}

dom.edAttach.addEventListener("click", () => dom.edFile.click());
dom.edFile.addEventListener("change", () => {
  const files = Array.from(dom.edFile.files ?? []);
  dom.edFile.value = "";
  void uploadFiles(files);
});

dom.edAttachments.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-attachment-delete]");
  if (!button || !store.editing) return;
  const id = Number(button.dataset.attachmentDelete);
  const file = store.editing.attachments.find((item) => item.id === id);
  if (!file || !window.confirm(`Xoá tệp “${file.name}”?`)) return;

  void api(`/api/attachments/${id}`, { method: "DELETE" })
    .then(async () => {
      if (store.editing) store.editing.attachments = store.editing.attachments.filter((item) => item.id !== id);
      renderAttachments();
      await refresh();
      toast("Đã xoá tệp");
    })
    .catch((error: unknown) => toast(error instanceof Error ? error.message : "Xoá tệp thất bại", "error"));
});

dom.edDone.addEventListener("click", () => {
  setDoneDraft(!store.doneDraft);
  scheduleSave(0);
});

dom.edSave.addEventListener("click", () => {
  void flush().then(() => {
    if (lastSaveFailed) return;
    if (!store.editing) {
      toast("Không có gì để lưu");
      return;
    }
    store.editing = null;
    hideModals();
    toast("Đã lưu ghi chú");
  });
});

dom.edDelete.addEventListener("click", () => {
  if (store.editing) askDelete(store.editing);
});

dom.editor.querySelector("[data-act='close-editor']")?.addEventListener("click", () => void closeEditor());
dom.overlay.addEventListener("click", () => void closeEditor());
dom.confirmBox.querySelector("[data-act='cancel-confirm']")?.addEventListener("click", hideModals);
dom.cfCancel.addEventListener("click", hideModals);
dom.cfOk.addEventListener("click", () => void confirmAction());

dom.importFile.addEventListener("change", async () => {
  const file = dom.importFile.files?.[0];
  if (!file) return;
  try {
    const report = await api<{ added: number; skipped: number; failed: number; errors: string[] }>("/api/import", {
      method: "POST",
      headers: JSON_HEADERS,
      body: await file.text(),
    });
    await refresh();
    const summary = `Nhập: +${report.added} · bỏ qua ${report.skipped}${report.failed ? ` · lỗi ${report.failed}` : ""}`;
    toast(report.errors[0] ? `${summary} — ${report.errors[0]}` : summary, report.failed ? "error" : "info", undefined, 5000);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Nhập dữ liệu thất bại", "error");
  } finally {
    dom.importFile.value = "";
  }
});

document.addEventListener("keydown", (event) => {
  const meta = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (meta && key === "k") {
    event.preventDefault();
    dom.search.focus();
    dom.search.select();
    return;
  }

  if (meta && key === "n") {
    event.preventDefault();
    openEditor(null);
    return;
  }

  if (meta && key === "s") {
    if (!dom.editor.hidden) {
      event.preventDefault();
      void flush().then(() => toast("Đã lưu ghi chú"));
    }
    return;
  }

  if (event.key === "Escape") {
    if (!dom.confirmBox.hidden) {
      hideModals();
    } else if (!dom.editor.hidden) {
      void closeEditor();
    }
    return;
  }

  if (event.key === "Enter" && meta && !dom.editor.hidden) {
    event.preventDefault();
    void flush();
  }
});

window.addEventListener("beforeunload", () => {
  if (dom.editor.hidden) return;
  saveDraftNow();
  const data = draft();
  if (!data.title?.trim() && !data.body?.trim()) return;
  if (!store.editing) {
    void fetch("/api/notes", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(data), keepalive: true });
  }
});

window.addEventListener("online", () => {
  if (!dom.editor.hidden && lastSaveFailed) void flush();
});

const NOTIFIED_KEY = "retro-notes-notified";

function loadNotified(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function saveNotified(map: Record<string, number>): void {
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 200);
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Bỏ qua khi trình duyệt chặn lưu trữ.
  }
}

async function checkReminders(): Promise<void> {
  if (!("Notification" in window)) return;
  const data = await api<{ notes: { id: number; title: string; dueAt: string }[] }>("/api/reminders");
  const notified = loadNotified();
  const now = Date.now();
  let changed = false;
  let shown = 0;

  for (const note of data.notes) {
    const due = Date.parse(note.dueAt);
    if (Number.isNaN(due) || due > now) continue;
    const key = `${note.id}:${note.dueAt}`;
    if (notified[key]) continue;
    notified[key] = now;
    changed = true;
    if (shown >= 3) continue;
    shown += 1;

    const label = note.title.trim() || "Ghi chú";
    if (Notification.permission === "granted") {
      try {
        const notification = new Notification(`Đến hạn: ${label}`, {
          body: new Date(note.dueAt).toLocaleString("vi-VN"),
          tag: key,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch {
        // Trình duyệt có thể chặn thông báo dù đã cấp quyền.
      }
    }
    toast(`Đến hạn: ${label}`, "info", undefined, 8000);
  }

  if (changed) saveNotified(notified);
}

window.setInterval(() => void checkReminders().catch(() => undefined), 30_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void checkReminders().catch(() => undefined);
});

dom.search.value = store.q;
syncNotifyButton();
tickClock();
window.setInterval(tickClock, 15_000);
void checkReminders().catch(() => undefined);
render();
