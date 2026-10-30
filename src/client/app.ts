import { escapeHtml, parseTags, renderNoteItem, renderTagPill } from "../shared/render.ts";
import { sanitizeHtml } from "../shared/html.ts";
import type { Attachment, Filter, Note, NoteInput, NoteVersion, Sort, Stats, TagCount, Task } from "../shared/types.ts";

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
  smartList: el<HTMLDivElement>("smart-list"),
  saveSearch: el<HTMLButtonElement>("save-search"),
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
  edVault: el<HTMLButtonElement>("ed-vault"),
  edVaultHint: el<HTMLSpanElement>("ed-vault-hint"),
  edAttachments: el<HTMLDivElement>("ed-attachments"),
  edLinks: el<HTMLDivElement>("ed-links"),
  edAttach: el<HTMLButtonElement>("ed-attach"),
  edFile: el<HTMLInputElement>("ed-file"),
  edStatus: el<HTMLSpanElement>("ed-status"),
  edNotify: el<HTMLButtonElement>("ed-notify"),
  edSave: el<HTMLButtonElement>("ed-save"),
  edDelete: el<HTMLButtonElement>("ed-delete"),
  edHistory: el<HTMLButtonElement>("ed-history"),
  historyBox: el<HTMLElement>("history"),
  reviewBox: el<HTMLElement>("review"),
  reviewList: el<HTMLDivElement>("review-list"),
  boardBox: el<HTMLElement>("board"),
  boardOpen: el<HTMLDivElement>("board-open"),
  boardDone: el<HTMLDivElement>("board-done"),
  boardOpenCount: el<HTMLSpanElement>("board-open-count"),
  boardDoneCount: el<HTMLSpanElement>("board-done-count"),
  hstList: el<HTMLDivElement>("hst-list"),
  hstTitle: el<HTMLDivElement>("hst-title"),
  hstDiff: el<HTMLDivElement>("hst-diff"),
  hstStatus: el<HTMLSpanElement>("hst-status"),
  hstRestore: el<HTMLButtonElement>("hst-restore"),
  confirmBox: el<HTMLElement>("confirm"),
  palette: el<HTMLElement>("palette"),
  palInput: el<HTMLInputElement>("pal-input"),
  palResults: el<HTMLUListElement>("pal-results"),
  palHint: el<HTMLParagraphElement>("pal-hint"),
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
const OUTBOX_KEY = "retro-notes-outbox";
let vaultEnabled = false;

type QueuedRequest = { path: string; method: string; headers: Record<string, string>; body: string };

function loadOutbox(): QueuedRequest[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as QueuedRequest[]) : [];
  } catch {
    return [];
  }
}

function saveOutbox(items: QueuedRequest[]): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-100)));
  } catch {
    // Bỏ qua khi trình duyệt chặn lưu trữ.
  }
}

function queueRequest(path: string, init: RequestInit): void {
  if (typeof init.body !== "string" || !init.method || init.method === "GET") return;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers)) {
    for (const [key, value] of Object.entries(init.headers)) headers[key] = String(value);
  }
  const item: QueuedRequest = { path, method: init.method, headers, body: init.body };
  saveOutbox([...loadOutbox().filter((queued) => queued.path !== path), item]);
}

async function flushOutbox(): Promise<void> {
  if (!navigator.onLine) return;
  const items = loadOutbox();
  if (items.length === 0) return;
  const remaining: QueuedRequest[] = [];
  let sent = 0;
  for (const item of items) {
    try {
      const response = await fetch(item.path, { method: item.method, headers: item.headers, body: item.body });
      if (!response.ok && response.status >= 500) remaining.push(item);
      else sent += 1;
    } catch {
      remaining.push(item);
    }
  }
  saveOutbox(remaining);
  if (sent > 0) {
    toast(`Đã gửi ${sent} thay đổi khi có mạng`);
    await refresh().catch(() => undefined);
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (init) queueRequest(path, init);
    throw new Error(
      init && init.method && init.method !== "GET"
        ? "Ngoại tuyến: thay đổi đã xếp hàng và sẽ tự gửi khi có mạng"
        : error instanceof Error
          ? error.message
          : "Không kết nối được máy chủ",
    );
  }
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

type SmartSearch = {
  id: string;
  name: string;
  q: string;
  filter: Filter;
  tag: string | null;
  sort: Sort;
};

const SMART_KEY = "retro-notes-smart";

const DEFAULT_SMART: SmartSearch[] = [
  { id: "week", name: "Việc tuần này", q: "is:active due:week", filter: "all", tag: null, sort: "updated" },
  { id: "pinned", name: "Ghim", q: "is:pinned", filter: "all", tag: null, sort: "pinned" },
  { id: "overdue", name: "Quá hạn", q: "due:overdue", filter: "all", tag: null, sort: "updated" },
];

function loadSmart(): SmartSearch[] {
  try {
    const raw = localStorage.getItem(SMART_KEY);
    if (!raw) return DEFAULT_SMART;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SMART;
    return parsed.filter(
      (item): item is SmartSearch =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SmartSearch).id === "string" &&
        typeof (item as SmartSearch).name === "string" &&
        typeof (item as SmartSearch).q === "string",
    );
  } catch {
    return DEFAULT_SMART;
  }
}

function saveSmart(items: SmartSearch[]): void {
  try {
    localStorage.setItem(SMART_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Bỏ qua khi trình duyệt chặn lưu trữ.
  }
}

function renderSmart(): void {
  const items = loadSmart();
  dom.smartList.innerHTML = items
    .map((item) => {
      const active =
        store.q === item.q && store.filter === item.filter && store.tag === item.tag && store.sort === item.sort;
      return `<div class="smart-row">
        <button type="button" class="smart-item${active ? " is-active" : ""}" data-smart-id="${escapeHtml(item.id)}" title="${escapeHtml(item.q || filterLabel(item.filter))}">
          <span class="smart-name">${escapeHtml(item.name)}</span>
          <span class="smart-query">${escapeHtml(item.q || filterLabel(item.filter))}</span>
        </button>
        <button type="button" class="smart-del" data-smart-del="${escapeHtml(item.id)}" aria-label="Xóa thư mục ${escapeHtml(item.name)}">&#10005;</button>
      </div>`;
    })
    .join("");
}

function applySmart(item: SmartSearch): void {
  store.q = item.q;
  store.filter = item.filter;
  store.tag = item.tag;
  store.sort = item.sort;
  dom.search.value = item.q;
  dom.sort.value = item.sort;
  void refresh();
}

function saveCurrentSearch(): void {
  if (!store.q && store.filter === "all" && !store.tag) {
    toast("Hãy nhập từ khóa hoặc chọn bộ lọc trước khi lưu", "error");
    return;
  }
  const suggested = store.q || (store.tag ? `#${store.tag}` : filterLabel(store.filter));
  const name = window.prompt("Tên thư mục thông minh:", suggested);
  if (!name?.trim()) return;
  const items = loadSmart();
  items.unshift({
    id: `${Date.now()}`,
    name: name.trim().slice(0, 40),
    q: store.q,
    filter: store.filter,
    tag: store.tag,
    sort: store.sort,
  });
  saveSmart(items);
  renderSmart();
  toast("Đã lưu thư mục thông minh");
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
  renderSmart();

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
  dom.palette.hidden = true;
  dom.historyBox.hidden = true;
  dom.reviewBox.hidden = true;
  dom.boardBox.hidden = true;
  document.body.classList.remove("modal-open");
}

function setDoneDraft(value: boolean): void {
  store.doneDraft = value;
  dom.edDone.classList.toggle("on", value);
  dom.edDone.setAttribute("aria-pressed", String(value));
}

function setVaultDraft(value: boolean): void {
  dom.edVault.classList.toggle("on", value);
  dom.edVault.setAttribute("aria-pressed", String(value));
  dom.edVault.disabled = !vaultEnabled;
  dom.edVaultHint.textContent = vaultEnabled
    ? "Mã hoá tiêu đề và nội dung; ghi chú khoá không tìm bằng FTS."
    : "Chưa đặt SOTAY_VAULT_KEY nên khoá đang tắt.";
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
  const media = isImage(file)
    ? `<button class="icon-btn" type="button" data-media-kind="ocr" data-media-id="${file.id}" title="OCR ảnh offline">OCR</button>`
    : isAudio(file)
      ? `<button class="icon-btn" type="button" data-media-kind="transcribe" data-media-id="${file.id}" title="Chép lời offline">NGHE</button>`
      : "";
  return `${media}<a class="attachment-download" href="/api/attachments/${file.id}?download=1">TẢI</a>
    <button class="icon-btn danger" type="button" data-attachment-delete="${file.id}" aria-label="Xóa tệp ${name}" title="Xóa tệp">&#10005;</button>`;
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

function renderLinks(data: { backlinks: { id: number; title: string }[]; outgoing: { title: string; id: number | null }[] }): void {
  const outgoing = data.outgoing.length
    ? data.outgoing
        .map((link) =>
          link.id
            ? `<button type="button" class="link-chip" data-link-id="${link.id}">[[${escapeHtml(link.title)}]]</button>`
            : `<span class="link-chip is-missing">[[${escapeHtml(link.title)}]]</span>`,
        )
        .join("")
    : "";
  const backlinks = data.backlinks.length
    ? data.backlinks
        .map(
          (link) =>
            `<button type="button" class="link-chip is-backlink" data-link-id="${link.id}">← ${escapeHtml(link.title || "Chưa đặt tên")}</button>`,
        )
        .join("")
    : "";

  dom.edLinks.innerHTML =
    outgoing || backlinks
      ? `${outgoing}${backlinks}`
      : `<p class="links-empty">Dùng [[Tên ghi chú]] để tạo liên kết. Ghi chú được nhắc tới sẽ hiện ở đây.</p>`;
}

async function loadLinks(note: Note | null): Promise<void> {
  if (!note) {
    renderLinks({ backlinks: [], outgoing: [] });
    return;
  }
  try {
    const data = await api<{ backlinks: { id: number; title: string }[]; outgoing: { title: string; id: number | null }[] }>(
      `/api/notes/${note.id}/links`,
    );
    if (store.editing?.id === note.id) renderLinks(data);
  } catch {
    if (store.editing?.id === note.id) renderLinks({ backlinks: [], outgoing: [] });
  }
}

async function openLinkedNote(id: number): Promise<void> {
  try {
    await flush();
    const data = await api<{ note: Note }>(`/api/notes/${id}`);
    openEditor(data.note);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Không mở được liên kết", "error");
  }
}

async function openDaily(): Promise<void> {
  try {
    const data = await api<{ note: Note }>("/api/daily", { method: "POST" });
    await refresh();
    openEditor(data.note);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Không mở được nhật ký", "error");
  }
}

function closeReview(): void {
  dom.reviewBox.hidden = true;
  dom.overlay.hidden = true;
  document.body.classList.remove("modal-open");
}

async function openReview(): Promise<void> {
  dom.reviewList.innerHTML = `<p class="history-empty">Đang tải...</p>`;
  showModal(dom.reviewBox);
  try {
    const data = await api<{ notes: Note[] }>("/api/review");
    dom.reviewList.innerHTML = data.notes.length
      ? data.notes
          .map(
            (note) =>
              `<button type="button" class="review-item" data-review-id="${note.id}">
                <span class="review-title">${escapeHtml(note.title.trim() || "Chưa đặt tên")}</span>
                <span class="review-meta">${new Date(note.updatedAt).toLocaleDateString("vi-VN")} · ${escapeHtml((note.bodyText || "").slice(0, 80))}</span>
              </button>`,
          )
          .join("")
      : `<p class="history-empty">Không có ghi chú nào cần ôn. Quá tốt.</p>`;
  } catch (error) {
    dom.reviewList.innerHTML = `<p class="history-empty">${escapeHtml(error instanceof Error ? error.message : "Không tải được")}</p>`;
  }
}

async function reviewNote(id: number): Promise<void> {
  try {
    const data = await api<{ note: Note }>(`/api/notes/${id}/review`, { method: "POST" });
    closeReview();
    await refresh();
    openEditor(data.note);
    toast("Đã ôn tập");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Không mở được ghi chú", "error");
  }
}

let boardTasks: Task[] = [];

function closeBoard(): void {
  dom.boardBox.hidden = true;
  dom.overlay.hidden = true;
  document.body.classList.remove("modal-open");
}

function boardCard(task: Task): string {
  return `<article class="board-card" draggable="true" data-board-note="${task.noteId}" data-board-index="${task.index}" data-board-done="${task.done}">
    <span class="board-task">${escapeHtml(task.text || "Việc chưa đặt tên")}</span>
    <span class="board-note">${escapeHtml(task.noteTitle || "Chưa đặt tên")}</span>
  </article>`;
}

function renderBoard(): void {
  const open = boardTasks.filter((task) => !task.done);
  const done = boardTasks.filter((task) => task.done);
  dom.boardOpen.innerHTML = open.length ? open.map(boardCard).join("") : `<p class="history-empty">Không còn việc.</p>`;
  dom.boardDone.innerHTML = done.length ? done.map(boardCard).join("") : `<p class="history-empty">Chưa có việc xong.</p>`;
  dom.boardOpenCount.textContent = String(open.length);
  dom.boardDoneCount.textContent = String(done.length);
}

async function loadBoard(): Promise<void> {
  try {
    const data = await api<{ tasks: Task[] }>("/api/tasks");
    boardTasks = data.tasks;
    renderBoard();
  } catch (error) {
    dom.boardOpen.innerHTML = `<p class="history-empty">${escapeHtml(error instanceof Error ? error.message : "Không tải được bảng")}</p>`;
    dom.boardDone.innerHTML = "";
  }
}

async function toggleBoardTask(noteId: number, index: number, done: boolean): Promise<void> {
  const task = boardTasks.find((item) => item.noteId === noteId && item.index === index);
  if (!task || task.done === done) return;
  try {
    await api(`/api/notes/${noteId}/tasks/${index}`, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ done }),
    });
    task.done = done;
    renderBoard();
    await refresh();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Không đổi được trạng thái", "error");
  }
}

async function openBoard(): Promise<void> {
  dom.boardOpen.innerHTML = `<p class="history-empty">Đang tải...</p>`;
  dom.boardDone.innerHTML = "";
  showModal(dom.boardBox);
  await loadBoard();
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
  setVaultDraft(note?.vault ?? false);
  dom.edHeading.textContent = note ? "SỬA GHI CHÚ" : "GHI CHÚ MỚI";
  dom.edDelete.hidden = !note;
  dom.edHistory.hidden = !note;
  void loadLinks(note);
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
    vault: dom.edVault.getAttribute("aria-pressed") === "true",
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
    dom.edHistory.hidden = false;
    setVaultDraft(result.note.vault);
    void loadLinks(result.note);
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

let historyVersions: NoteVersion[] = [];
let historySelected: number | null = null;

function closeHistory(): void {
  dom.historyBox.hidden = true;
  if (dom.editor.hidden) {
    dom.overlay.hidden = true;
    document.body.classList.remove("modal-open");
  }
}

function diffLines(before: string[], after: string[]): { kind: "same" | "add" | "del"; text: string }[] {
  const n = before.length;
  const m = after.length;
  if (n * m > 250_000) {
    return [
      ...before.map((text) => ({ kind: "del" as const, text })),
      ...after.map((text) => ({ kind: "add" as const, text })),
    ];
  }

  const table: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i]![j] = before[i] === after[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const result: { kind: "same" | "add" | "del"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      result.push({ kind: "same", text: before[i]! });
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      result.push({ kind: "del", text: before[i]! });
      i += 1;
    } else {
      result.push({ kind: "add", text: after[j]! });
      j += 1;
    }
  }
  while (i < n) result.push({ kind: "del", text: before[i++]! });
  while (j < m) result.push({ kind: "add", text: after[j++]! });
  return result;
}

function historyMeta(version: NoteVersion): string {
  return [
    version.done ? "xong" : "",
    version.pinned ? "ghim" : "",
    ...version.tags.map((tag) => `#${tag}`),
    version.dueAt ? `hạn ${new Date(version.dueAt).toLocaleString("vi-VN")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function renderHistoryDiff(version: NoteVersion): void {
  const current = store.editing;
  if (!current) return;
  dom.hstTitle.textContent = `${version.title.trim() || "Chưa đặt tên"} · ${new Date(version.createdAt).toLocaleString("vi-VN")}`;
  const before = version.bodyText.split("\n");
  const after = current.bodyText.split("\n");
  const lines = diffLines(before, after);
  const changed = lines.some((line) => line.kind !== "same");
  dom.hstDiff.innerHTML = changed
    ? lines
        .map(
          (line) =>
            `<span class="diff-line ${line.kind}">${line.kind === "add" ? "+ " : line.kind === "del" ? "- " : "  "}${escapeHtml(line.text)}</span>`,
        )
        .join("") +
      (historyMeta(version)
        ? `<span class="diff-line meta">${escapeHtml(historyMeta(version))}</span>`
        : "")
    : `<p class="history-empty">Không có thay đổi nội dung so với bản hiện tại.</p>${
        historyMeta(version)
          ? `<p class="history-empty">${escapeHtml(historyMeta(version))}</p>`
          : ""
      }`;
}

function renderHistory(): void {
  if (historyVersions.length === 0) {
    dom.hstList.innerHTML = `<p class="history-empty">Chưa có phiên bản nào.</p>`;
    dom.hstTitle.textContent = "Chưa có lịch sử";
    dom.hstDiff.innerHTML = `<p class="history-empty">Bản này sẽ được lưu khi bạn sửa nội dung.</p>`;
    dom.hstRestore.disabled = true;
    return;
  }

  dom.hstList.innerHTML = historyVersions
    .map(
      (version) =>
        `<button type="button" class="history-item${historySelected === version.id ? " is-active" : ""}" data-version-id="${version.id}">
          <span class="history-item-title">${escapeHtml(version.title.trim() || "Chưa đặt tên")}</span>
          <span class="history-item-date">${new Date(version.createdAt).toLocaleString("vi-VN")}</span>
        </button>`,
    )
    .join("");

  const selected = historyVersions.find((version) => version.id === historySelected) ?? historyVersions[0]!;
  historySelected = selected.id;
  dom.hstRestore.disabled = false;
  renderHistoryDiff(selected);
}

async function openHistory(): Promise<void> {
  if (!store.editing) return;
  await flush();
  const note = store.editing;
  if (!note) return;
  historyVersions = [];
  historySelected = null;
  dom.hstList.innerHTML = `<p class="history-empty">Đang tải...</p>`;
  dom.hstDiff.innerHTML = "";
  dom.hstStatus.textContent = "ĐANG TẢI";
  dom.hstRestore.disabled = true;
  showModal(dom.historyBox);

  try {
    const data = await api<{ versions: NoteVersion[] }>(`/api/notes/${note.id}/versions`);
    historyVersions = data.versions;
    historySelected = data.versions[0]?.id ?? null;
    dom.hstStatus.textContent = `${data.versions.length} PHIÊN BẢN`;
    renderHistory();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Không tải được lịch sử", "error");
    closeHistory();
  }
}

async function restoreHistory(): Promise<void> {
  if (!store.editing || !historySelected) return;
  const selected = historyVersions.find((version) => version.id === historySelected);
  if (!selected) return;
  const label = selected.title.trim() || "Chưa đặt tên";
  if (!window.confirm(`Khôi phục phiên bản "${label}"? Bản hiện tại sẽ được lưu vào lịch sử.`)) return;

  try {
    const data = await api<{ note: Note }>(`/api/notes/${store.editing.id}/versions/${historySelected}/restore`, {
      method: "POST",
    });
    store.editing = data.note;
    dom.edTitle.value = data.note.title;
    dom.edBody.innerHTML = sanitizeHtml(data.note.body);
    dom.edTags.value = data.note.tags.join(", ");
    dom.edDue.value = toLocalInput(data.note.dueAt);
    setDoneDraft(data.note.done);
    renderAttachments();
    void loadLinks(data.note);
    await refresh();
    closeHistory();
    setStatus("ĐÃ KHÔI PHỤC");
    toast("Đã khôi phục phiên bản");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Khôi phục thất bại", "error");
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

type PaletteItem = {
  kind: "note" | "action" | "create";
  label: string;
  meta: string;
  run: () => void | Promise<void>;
};

let paletteItems: PaletteItem[] = [];
let paletteIndex = 0;
let paletteSeq = 0;
let paletteTimer: number | undefined;

function quickDue(value: string): string | null {
  const now = new Date();
  const lower = value.toLowerCase();
  if (lower === "today" || lower === "hom-nay") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0).toISOString();
  }
  if (lower === "tomorrow" || lower === "mai") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0).toISOString();
  }
  const time = value.match(/^(\d{1,2}):(\d{2})$/);
  if (time) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(time[1]), Number(time[2])).toISOString();
  }
  const date = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (date) {
    return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]), 9, 0).toISOString();
  }
  const relative = lower.match(/^\+(\d+)([dh])$/);
  if (relative) {
    const amount = Number(relative[1]) * (relative[2] === "d" ? 86_400_000 : 3_600_000);
    return new Date(now.getTime() + amount).toISOString();
  }
  return null;
}

function parseQuick(raw: string): NoteInput & { title: string; body: string } {
  const tokens = raw.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  const words: string[] = [];
  const tags: string[] = [];
  let dueAt: string | null = null;
  let pinned = false;
  let done = false;

  for (const token of tokens) {
    if (token.startsWith("#") && token.length > 1) {
      tags.push(token.slice(1).replace(/^"|"$/g, ""));
    } else if (token.startsWith("@") && token.length > 1) {
      dueAt = quickDue(token.slice(1).replace(/^"|"$/g, "")) ?? dueAt;
    } else if (token === "!pin") {
      pinned = true;
    } else if (token === "!done") {
      done = true;
    } else {
      words.push(token.replace(/^"|"$/g, ""));
    }
  }

  return { title: words.join(" ").trim(), body: "", tags, pinned, done, dueAt };
}

function paletteActions(): PaletteItem[] {
  const openFilter = (filter: Filter, q = "") => async () => {
    closePalette();
    store.filter = filter;
    store.q = q;
    dom.search.value = q;
    await refresh();
  };
  return [
    { kind: "action", label: "Ghi chú mới", meta: "Ctrl+N", run: () => { closePalette(); openEditor(null); } },
    { kind: "action", label: "Thùng rác", meta: "is:trash", run: openFilter("trash") },
    { kind: "action", label: "Lưu trữ", meta: "is:archived", run: openFilter("archived") },
    { kind: "action", label: "Đang làm", meta: "is:active", run: openFilter("active") },
    { kind: "action", label: "Tất cả ghi chú", meta: "is:all", run: openFilter("all") },
    { kind: "action", label: "Tải dữ liệu JSON", meta: "sao lưu", run: () => { closePalette(); location.href = "/api/export?format=json"; } },
  ];
}

function renderPalette(): void {
  if (paletteItems.length === 0) {
    dom.palResults.innerHTML = `<li class="pal-empty">Không có lệnh phù hợp.</li>`;
    return;
  }
  paletteIndex = Math.max(0, Math.min(paletteIndex, paletteItems.length - 1));
  dom.palResults.innerHTML = paletteItems
    .map((item, index) => {
      const active = index === paletteIndex;
      return `<li class="pal-item${active ? " is-active" : ""}" role="option" aria-selected="${active}">
        <button type="button" class="pal-btn" data-pal-index="${index}">
          <span class="pal-kind">${item.kind === "note" ? "GHI CHÚ" : item.kind === "create" ? "TẠO" : "LỆNH"}</span>
          <span class="pal-label">${escapeHtml(item.label)}</span>
          <span class="pal-meta">${escapeHtml(item.meta)}</span>
        </button>
      </li>`;
    })
    .join("");
  dom.palResults.querySelector<HTMLElement>(".is-active")?.scrollIntoView({ block: "nearest" });
}

async function refreshPalette(): Promise<void> {
  const raw = dom.palInput.value.trim();
  const seq = ++paletteSeq;
  paletteIndex = 0;

  if (!raw) {
    paletteItems = paletteActions();
    renderPalette();
    return;
  }

  if (raw.startsWith(">")) {
    const needle = raw.slice(1).trim().toLowerCase();
    paletteItems = paletteActions().filter((item) => item.label.toLowerCase().includes(needle));
    renderPalette();
    return;
  }

  const parsed = parseQuick(raw);
  const createItem: PaletteItem | null = parsed.title
    ? {
        kind: "create",
        label: `Tạo: ${parsed.title}`,
        meta: [(parsed.tags ?? []).map((tag) => `#${tag}`).join(" "), parsed.dueAt ? "có hạn" : "", parsed.pinned ? "ghim" : ""]
          .filter(Boolean)
          .join(" · ") || "Ctrl+Enter",
        run: () => quickCapture(raw),
      }
    : null;

  dom.palResults.innerHTML = `<li class="pal-empty">Đang tìm...</li>`;
  try {
    const params = new URLSearchParams({ q: raw, filter: "all", sort: "updated" });
    const data = await api<{ notes: Note[] }>(`/api/notes?${params.toString()}`);
    if (seq !== paletteSeq) return;

    const items: PaletteItem[] = data.notes.slice(0, 8).map((note) => ({
      kind: "note",
      label: note.title.trim() || "Chưa đặt tên",
      meta: [note.done ? "xong" : "", note.pinned ? "ghim" : "", ...note.tags.map((tag) => `#${tag}`)].filter(Boolean).join(" · ") || new Date(note.updatedAt).toLocaleDateString("vi-VN"),
      run: () => { closePalette(); openEditor(note); },
    }));

    paletteItems = createItem ? (items.length ? [...items, createItem] : [createItem]) : items;
    renderPalette();
  } catch {
    if (seq !== paletteSeq) return;
    paletteItems = createItem ? [createItem] : [];
    renderPalette();
  }
}

function openPalette(prefill = ""): void {
  dom.palInput.value = prefill;
  showModal(dom.palette);
  dom.palInput.focus();
  dom.palInput.select();
  void refreshPalette();
}

function closePalette(): void {
  paletteSeq += 1;
  dom.palette.hidden = true;
  if (dom.editor.hidden && dom.confirmBox.hidden) {
    dom.overlay.hidden = true;
    document.body.classList.remove("modal-open");
  }
}

async function quickCapture(raw: string): Promise<void> {
  const parsed = parseQuick(raw);
  if (!parsed.title.trim()) {
    toast("Nhập nội dung trước khi tạo", "error");
    return;
  }
  try {
    const result = await api<{ note: Note }>("/api/notes", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(parsed),
    });
    closePalette();
    await refresh();
    toast(`Đã tạo: ${result.note.title.trim() || "ghi chú"}`);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Tạo nhanh thất bại", "error");
  }
}

function runPaletteItem(index = paletteIndex): void {
  const item = paletteItems[index];
  if (item) void item.run();
}

dom.palInput.addEventListener("input", () => {
  window.clearTimeout(paletteTimer);
  paletteTimer = window.setTimeout(() => void refreshPalette(), 160);
});

dom.palInput.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    paletteIndex = (paletteIndex + direction + paletteItems.length) % Math.max(1, paletteItems.length);
    renderPalette();
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      void quickCapture(dom.palInput.value.trim());
      return;
    }
    runPaletteItem();
  }
  if (event.key === "Escape") closePalette();
});

dom.palResults.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-pal-index]");
  if (!button) return;
  runPaletteItem(Number(button.dataset.palIndex));
});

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

  if (actionEl.dataset.act === "palette") {
    openPalette();
    return;
  }

  if (actionEl.dataset.act === "daily") {
    void openDaily();
    return;
  }

  if (actionEl.dataset.act === "review") {
    void openReview();
    return;
  }

  if (actionEl.dataset.act === "board") {
    void openBoard();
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

dom.saveSearch.addEventListener("click", saveCurrentSearch);
dom.smartList.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const del = target.closest<HTMLButtonElement>("[data-smart-del]");
  if (del?.dataset.smartDel) {
    saveSmart(loadSmart().filter((item) => item.id !== del.dataset.smartDel));
    renderSmart();
    return;
  }
  const button = target.closest<HTMLButtonElement>("[data-smart-id]");
  const item = button ? loadSmart().find((candidate) => candidate.id === button.dataset.smartId) : null;
  if (item) applySmart(item);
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
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-cmd], button[data-checklist]");
  if (!button) return;
  if (button.dataset.checklist) {
    insertChecklist();
    return;
  }
  if (!button.dataset.cmd) return;
  runCommand(button.dataset.cmd, button.dataset.value);
});

function insertChecklist(): void {
  dom.edBody.focus();
  if (savedRange) {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(savedRange);
  }
  document.execCommand("insertHTML", false, '<ul class="checklist"><li data-check="false">Việc mới</li></ul>');
  scheduleSave();
}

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

async function extractMedia(file: Attachment, kind: "ocr" | "transcribe"): Promise<void> {
  if (!store.editing) return;
  setStatus(kind === "ocr" ? "ĐANG OCR..." : "ĐANG CHÉP LỜI...");
  try {
    const data = await api<{ text: string }>(`/api/attachments/${file.id}/${kind}`, { method: "POST" });
    if (!data.text.trim()) {
      setStatus("KHÔNG CÓ CHỮ");
      toast("Không nhận được nội dung", "error");
      return;
    }
    const paragraphs = data.text
      .split(/\n{2,}/)
      .map((line) => `<p>${escapeHtml(line).replace(/\n/g, "<br>")}</p>`)
      .join("");
    dom.edBody.insertAdjacentHTML("beforeend", `<h3>${kind === "ocr" ? "OCR" : "CHÉP LỜI"}: ${escapeHtml(file.name)}</h3>${paragraphs}`);
    scheduleSave(0);
    setStatus("ĐÃ THÊM NỘI DUNG");
    toast(kind === "ocr" ? "Đã OCR vào ghi chú" : "Đã thêm bản chép lời");
  } catch (error) {
    setStatus("THẤT BẠI", "error");
    toast(error instanceof Error ? error.message : "Không xử lý được tệp", "error");
  }
}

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

dom.edLinks.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-link-id]");
  if (button?.dataset.linkId) void openLinkedNote(Number(button.dataset.linkId));
});

dom.edAttachments.addEventListener("click", (event) => {
  const media = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-media-kind]");
  if (media?.dataset.mediaId && store.editing) {
    const file = store.editing.attachments.find((item) => item.id === Number(media.dataset.mediaId));
    if (file) void extractMedia(file, media.dataset.mediaKind === "ocr" ? "ocr" : "transcribe");
    return;
  }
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

dom.edVault.addEventListener("click", () => {
  if (!vaultEnabled) {
    toast("Đặt SOTAY_VAULT_KEY rồi khởi động lại để dùng khoá", "error");
    return;
  }
  setVaultDraft(dom.edVault.getAttribute("aria-pressed") !== "true");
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

dom.edHistory.addEventListener("click", () => void openHistory());
dom.hstList.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-version-id]");
  if (!button) return;
  historySelected = Number(button.dataset.versionId);
  renderHistory();
});
dom.hstRestore.addEventListener("click", () => void restoreHistory());
dom.historyBox.querySelector("[data-act='close-history']")?.addEventListener("click", closeHistory);
dom.historyBox.querySelector("#hst-close")?.addEventListener("click", closeHistory);
dom.reviewList.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-review-id]");
  if (button?.dataset.reviewId) void reviewNote(Number(button.dataset.reviewId));
});
dom.reviewBox.querySelector("[data-act='close-review']")?.addEventListener("click", closeReview);
dom.reviewBox.querySelector("#review-close")?.addEventListener("click", closeReview);

dom.boardBox.querySelector("[data-act='close-board']")?.addEventListener("click", closeBoard);
dom.boardBox.querySelector("#board-close")?.addEventListener("click", closeBoard);
dom.boardBox.addEventListener("click", (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>(".board-card");
  if (!card) return;
  void toggleBoardTask(Number(card.dataset.boardNote), Number(card.dataset.boardIndex), card.dataset.boardDone !== "true");
});
dom.boardBox.addEventListener("dragstart", (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>(".board-card");
  if (!card || !event.dataTransfer) return;
  event.dataTransfer.setData("text/plain", `${card.dataset.boardNote}:${card.dataset.boardIndex}`);
  event.dataTransfer.effectAllowed = "move";
});
dom.boardBox.addEventListener("dragover", (event) => {
  const column = (event.target as HTMLElement).closest<HTMLElement>(".board-col");
  if (!column) return;
  event.preventDefault();
  column.classList.add("is-over");
});
dom.boardBox.addEventListener("dragleave", (event) => {
  const column = (event.target as HTMLElement).closest<HTMLElement>(".board-col");
  if (column && !column.contains(event.relatedTarget as Node | null)) column.classList.remove("is-over");
});
dom.boardBox.addEventListener("drop", (event) => {
  const column = (event.target as HTMLElement).closest<HTMLElement>(".board-col");
  if (!column || !event.dataTransfer) return;
  event.preventDefault();
  column.classList.remove("is-over");
  const raw = event.dataTransfer.getData("text/plain");
  const [rawNote, rawIndex] = raw.split(":");
  const noteId = Number(rawNote);
  const index = Number(rawIndex);
  if (!Number.isFinite(noteId) || !Number.isFinite(index)) return;
  void toggleBoardTask(noteId, index, column.dataset.boardDone === "true");
});

dom.editor.querySelector("[data-act='close-editor']")?.addEventListener("click", () => void closeEditor());
dom.palette.querySelector("[data-act='close-palette']")?.addEventListener("click", closePalette);
dom.overlay.addEventListener("click", () => {
  if (!dom.palette.hidden) {
    closePalette();
    return;
  }
  if (!dom.historyBox.hidden) {
    closeHistory();
    return;
  }
  if (!dom.reviewBox.hidden) {
    closeReview();
    return;
  }
  if (!dom.boardBox.hidden) {
    closeBoard();
    return;
  }
  void closeEditor();
});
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
    openPalette();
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
    if (!dom.palette.hidden) {
      closePalette();
    } else if (!dom.historyBox.hidden) {
      closeHistory();
    } else if (!dom.reviewBox.hidden) {
      closeReview();
    } else if (!dom.boardBox.hidden) {
      closeBoard();
    } else if (!dom.confirmBox.hidden) {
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
  void flushOutbox();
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
void flushOutbox();
void api<{ ready: boolean }>("/api/vault")
  .then((data) => {
    vaultEnabled = data.ready;
    setVaultDraft(false);
  })
  .catch(() => undefined);
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}
render();
