import type { Filter, Note, Sort, Stats, TagCount } from "../shared/types.ts";
import { escapeHtml, renderEmpty, renderNoteItem, renderTagPill } from "../shared/render.ts";

type PageProps = {
  notes: Note[];
  tags: TagCount[];
  stats: Stats;
  filter: Filter;
  q: string;
  tag: string | null;
  sort: Sort;
};

function tabLabel(filter: Filter): string {
  if (filter === "active") return "ĐANG LÀM";
  if (filter === "done") return "XONG";
  if (filter === "archived") return "LƯU TRỮ";
  if (filter === "trash") return "THÙNG RÁC";
  return "TẤT CẢ";
}

function sortLabel(sort: Sort): string {
  if (sort === "updated") return "MỚI CẬP NHẬT";
  if (sort === "created") return "MỚI TẠO";
  if (sort === "title") return "TÊN A-Z";
  return "GHIM TRƯỚC";
}

export function page(props: PageProps): string {
  const { notes, tags, stats, filter, q, tag, sort } = props;
  const boot = JSON.stringify({ notes, tags, stats, filter, q, tag, sort }).replace(/</g, "\\u003c");

  const tabs = (["all", "active", "done", "archived", "trash"] as const)
    .map(
      (value) =>
        `<button class="tab${filter === value ? " is-active" : ""}" role="tab" aria-selected="${filter === value}" data-filter="${value}">${tabLabel(value)}</button>`,
    )
    .join("");

  const sortOptions = (["pinned", "updated", "created", "title"] as const)
    .map((value) => `<option value="${value}"${sort === value ? " selected" : ""}>${sortLabel(value)}</option>`)
    .join("");

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>GHI CHÚ RETRO</title>
<meta name="theme-color" content="#1f4fd8">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=VT323&family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<div class="desktop">
  <div class="window" id="win">
    <header class="win-head">
      <div class="win-title"><span class="win-glyph" aria-hidden="true"></span>GHI-CHÚ.EXE</div>
      <div class="win-btns">
        <button class="win-btn" data-act="chrome" data-kind="min" aria-label="Thu nhỏ">_</button>
        <button class="win-btn" data-act="chrome" data-kind="max" aria-label="Phóng to">&#9633;</button>
        <button class="win-btn close" data-act="chrome" data-kind="close" aria-label="Đóng">&#10005;</button>
      </div>
    </header>

    <div class="app">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark">GC</div>
          <div class="brand-text">
            <div class="brand-title">GHI CHÚ RETRO</div>
            <div class="brand-sub">cục bộ · fts5</div>
          </div>
        </div>

        <button class="btn btn-blue new-note" data-act="new" type="button">+ GHI CHÚ MỚI</button>
        <button class="btn palette-open" data-act="palette" type="button" title="Ctrl+K">LỆNH NHANH <kbd>CTRL K</kbd></button>
        <div class="side-quick">
          <button class="btn" data-act="daily" type="button">HÔM NAY</button>
          <button class="btn" data-act="review" type="button">ÔN TẬP</button>
          <button class="btn" data-act="board" type="button">BẢNG VIỆC</button>
        </div>

        <div class="side-section">
          <div class="side-label">THẺ</div>
          <div class="tag-list" id="tag-list">${tags.map((item) => renderTagPill(item, tag === item.name)).join("")}
            ${tags.length === 0 ? `<p class="side-empty">chưa có thẻ</p>` : ""}
          </div>
        </div>

        <div class="side-section">
          <div class="side-label">THƯ MỤC THÔNG MINH <button class="mini-btn" id="save-search" type="button" title="Lưu tìm kiếm hiện tại">+</button></div>
          <div class="smart-list" id="smart-list"></div>
        </div>

        <div class="rules">
          <div class="rules-title">QUY TẮC</div>
          <ul>
            <li>Dùng 1 màu nhấn</li>
            <li>Viền luôn 1px</li>
            <li>Không đổ bóng nặng</li>
          </ul>
        </div>

        <div class="side-stats" id="side-stats">
          <span><b>${stats.total}</b> tổng</span>
          <span><b>${stats.active}</b> đang làm</span>
          <span><b>${stats.done}</b> xong</span>
          <span><b>${stats.archived}</b> lưu trữ</span>
          <span><b>${stats.trash}</b> thùng rác</span>
        </div>

        <div class="data-actions" aria-label="Xuất nhập dữ liệu">
          <a class="btn data-btn" href="/api/export?format=json" download title="Tải toàn bộ dữ liệu dạng JSON">JSON</a>
          <a class="btn data-btn" href="/api/export?format=markdown" download title="Tải toàn bộ dữ liệu dạng Markdown">.MD</a>
          <button class="btn data-btn" type="button" data-act="import" title="Nhập ghi chú từ tệp JSON">NHẬP</button>
          <input id="import-file" type="file" accept=".json,application/json" hidden>
        </div>
      </aside>

      <main class="content">
        <div class="toolbar">
          <div class="tabs" role="tablist" aria-label="Lọc ghi chú">${tabs}</div>
          <label class="sort">
            <span class="search-label">SẮP XẾP</span>
            <select id="sort" class="input sort-select" aria-label="Sắp xếp ghi chú">${sortOptions}</select>
          </label>
          <label class="search">
            <span class="search-label">TÌM</span>
            <input id="search" class="input" type="search" placeholder="Gõ lệnh tìm kiếm…" value="${escapeHtml(q)}" autocomplete="off" spellcheck="false">
            <kbd>CTRL K</kbd>
          </label>
        </div>

        <ul class="note-list" id="note-list">${notes.map(renderNoteItem).join("")}</ul>
        <div class="empty" id="empty"${notes.length ? " hidden" : ""}>${renderEmpty(filter, q)}</div>
      </main>
    </div>

    <footer class="statusbar">
      <span id="sb-filter" class="status-key">${tabLabel(filter)}</span>
      <span id="sb-count">${notes.length} HIỂN THỊ / ${stats.total} TỔNG</span>
      <span class="grow"></span>
      <span class="status-dim">SQLITE WAL</span>
      <span class="status-dim">FTS5</span>
      <span id="sb-clock">--:--</span>
    </footer>
  </div>
</div>

<div class="overlay" id="overlay" hidden></div>

<section class="modal" id="editor" role="dialog" aria-modal="true" aria-labelledby="ed-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="ed-heading">GHI CHÚ MỚI</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="close-editor" aria-label="Đóng trình soạn">&#10005;</button>
    </div>
  </header>
  <div class="modal-body">
    <label class="field">
      <span class="field-label">TIÊU ĐỀ</span>
      <input id="ed-title" class="input" maxlength="120" placeholder="Chưa đặt tên" spellcheck="false">
    </label>
    <div class="field grow">
      <span class="field-label">NỘI DUNG</span>
      <div class="editor-tools" role="toolbar" aria-label="Định dạng nội dung">
        <button class="tool" type="button" data-cmd="bold" title="Đậm (Ctrl+B)" aria-label="Đậm"><b>B</b></button>
        <button class="tool" type="button" data-cmd="italic" title="Nghiêng (Ctrl+I)" aria-label="Nghiêng"><i>I</i></button>
        <button class="tool" type="button" data-cmd="underline" title="Gạch chân (Ctrl+U)" aria-label="Gạch chân"><u>U</u></button>
        <button class="tool" type="button" data-cmd="strikeThrough" title="Gạch ngang" aria-label="Gạch ngang"><s>S</s></button>
        <select class="tool-select" id="ed-size" aria-label="Cỡ chữ">
          <option value="">CỠ</option>
          <option value="1">Nhỏ</option>
          <option value="2">Vừa nhỏ</option>
          <option value="3">Thường</option>
          <option value="4">Lớn</option>
          <option value="5">Rất lớn</option>
          <option value="6">Khổng lồ</option>
          <option value="7">Cực đại</option>
        </select>
        <button class="tool" type="button" data-cmd="formatBlock" data-value="h2" title="Tiêu đề lớn" aria-label="Tiêu đề lớn">H2</button>
        <button class="tool" type="button" data-cmd="formatBlock" data-value="h3" title="Tiêu đề nhỏ" aria-label="Tiêu đề nhỏ">H3</button>
        <button class="tool" type="button" data-cmd="formatBlock" data-value="blockquote" title="Trích dẫn" aria-label="Trích dẫn">&ldquo;&rdquo;</button>
        <button class="tool" type="button" data-cmd="insertUnorderedList" title="Danh sách" aria-label="Danh sách">&bull;</button>
        <button class="tool" type="button" data-cmd="insertOrderedList" title="Danh sách đánh số" aria-label="Danh sách đánh số">1.</button>
        <button class="tool" type="button" data-checklist="1" title="Chèn việc cần làm" aria-label="Chèn việc cần làm">[ ]</button>
        <button class="tool" type="button" data-cmd="removeFormat" title="Bỏ định dạng" aria-label="Bỏ định dạng">X</button>
      </div>
      <div id="ed-body" class="input rich-editor" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Gõ ghi chú…" spellcheck="true"></div>
    </div>
    <div class="field-row">
      <label class="field grow">
        <span class="field-label">THẺ</span>
        <input id="ed-tags" class="input" placeholder="công việc, ý tưởng" spellcheck="false">
      </label>
      <button class="done-toggle" id="ed-done" type="button" aria-pressed="false">
        <span class="check" aria-hidden="true"></span>
        <span>XONG</span>
      </button>
    </div>
    <div class="field links-field">
      <span class="field-label">LIÊN KẾT</span>
      <div class="links-panel" id="ed-links"></div>
    </div>
    <div class="field-row due-row">
      <label class="field grow">
        <span class="field-label">HẠN CHÓT</span>
        <input id="ed-due" class="input" type="datetime-local">
      </label>
      <button class="btn" id="ed-due-clear" type="button" title="Bỏ hạn chót">XOA HẠN</button>
    </div>
    <div class="field-row vault-row">
      <button class="done-toggle" id="ed-vault" type="button" aria-pressed="false">
        <span class="check" aria-hidden="true"></span>
        <span>KHOÁ</span>
      </button>
      <span class="attach-hint" id="ed-vault-hint">Mã hoá tiêu đề và nội dung bằng SOTAY_VAULT_KEY.</span>
    </div>
    <div class="field">
      <span class="field-label">TỆP ĐÍNH KÈM</span>
      <div class="attachment-list" id="ed-attachments"></div>
      <div class="attachment-actions">
        <input id="ed-file" type="file" multiple hidden>
        <button class="btn" id="ed-attach" type="button">CHỌN TỆP</button>
        <span class="attach-hint">Tối đa 100 MB mỗi tệp</span>
      </div>
    </div>
  </div>
  <footer class="modal-foot">
    <div class="foot-status">
      <span class="status-text" id="ed-status">SẴN SÀNG</span>
      <button class="btn" id="ed-notify" type="button" hidden>BẬT THÔNG BÁO</button>
    </div>
    <div class="foot-btns">
      <button class="btn" id="ed-history" type="button" hidden>LỊCH SỬ</button>
      <button class="btn danger" id="ed-delete" type="button" hidden>XÓA</button>
      <button class="btn btn-blue" id="ed-save" type="button">LƯU</button>
    </div>
  </footer>
</section>

<section class="modal modal-sm" id="confirm" role="dialog" aria-modal="true" aria-labelledby="cf-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="cf-heading">XÁC NHẬN?</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="cancel-confirm" aria-label="Huỷ">&#10005;</button>
    </div>
  </header>
  <div class="modal-body">
    <p class="confirm-text" id="cf-text">Xoá ghi chú này?</p>
  </div>
  <footer class="modal-foot end">
    <div class="foot-btns">
      <button class="btn" id="cf-cancel" type="button">HUỶ</button>
      <button class="btn btn-blue" id="cf-ok" type="button">XOÁ</button>
    </div>
  </footer>
</section>

<section class="modal board-modal" id="board" role="dialog" aria-modal="true" aria-labelledby="bd-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="bd-heading">BẢNG VIỆC</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="close-board" aria-label="Đóng bảng việc">&#10005;</button>
    </div>
  </header>
  <div class="modal-body">
    <p class="review-hint">Kéo thẻ giữa hai cột hoặc bấm vào thẻ để đổi trạng thái. Việc lấy từ mọi ghi chú đang hoạt động.</p>
    <div class="board-cols">
      <section class="board-col" data-board-done="false">
        <h3 class="board-title">CẦN LÀM <span id="board-open-count">0</span></h3>
        <div class="board-list" id="board-open"></div>
      </section>
      <section class="board-col" data-board-done="true">
        <h3 class="board-title">XONG <span id="board-done-count">0</span></h3>
        <div class="board-list" id="board-done"></div>
      </section>
    </div>
  </div>
  <footer class="modal-foot end">
    <div class="foot-btns"><button class="btn" id="board-close" type="button">ĐÓNG</button></div>
  </footer>
</section>

<section class="modal modal-sm" id="review" role="dialog" aria-modal="true" aria-labelledby="rv-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="rv-heading">ÔN TẬP GHI CHÚ</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="close-review" aria-label="Đóng ôn tập">&#10005;</button>
    </div>
  </header>
  <div class="modal-body">
    <p class="review-hint">Những ghi chú cũ chưa đụng tới 7 ngày. Mở một cái để đọc lại và đưa nó lên đầu danh sách.</p>
    <div class="review-list" id="review-list"></div>
  </div>
  <footer class="modal-foot end">
    <div class="foot-btns">
      <button class="btn" id="review-close" type="button">ĐÓNG</button>
    </div>
  </footer>
</section>

<section class="modal history" id="history" role="dialog" aria-modal="true" aria-labelledby="hst-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="hst-heading">LỊCH SỬ THAY ĐỔI</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="close-history" aria-label="Đóng lịch sử">&#10005;</button>
    </div>
  </header>
  <div class="modal-body history-body">
    <div class="history-list" id="hst-list"></div>
    <div class="history-view">
      <div class="history-title" id="hst-title">Chọn một phiên bản</div>
      <div class="history-diff" id="hst-diff"><p class="history-empty">So sánh phiên bản với nội dung hiện tại.</p></div>
    </div>
  </div>
  <footer class="modal-foot">
    <div class="foot-status"><span class="status-text" id="hst-status">TỐI ĐA 100 PHIÊN BẢN</span></div>
    <div class="foot-btns">
      <button class="btn" id="hst-close" type="button">ĐÓNG</button>
      <button class="btn btn-blue" id="hst-restore" type="button" disabled>KHÔI PHỤC</button>
    </div>
  </footer>
</section>

<section class="modal modal-sm palette" id="palette" role="dialog" aria-modal="true" aria-labelledby="pal-heading" hidden>
  <header class="win-head">
    <div class="win-title" id="pal-heading">LỆNH NHANH</div>
    <div class="win-btns">
      <button class="win-btn close" data-act="close-palette" aria-label="Đóng lệnh nhanh">&#10005;</button>
    </div>
  </header>
  <div class="modal-body palette-body">
    <label class="field">
      <span class="field-label">TÌM HOẶC GÕ LỆNH</span>
      <input id="pal-input" class="input" type="text" autocomplete="off" spellcheck="false" placeholder="mua sữa #việc @19:00 !pin">
    </label>
    <p class="palette-hint" id="pal-hint">Enter mở · Ctrl+Enter tạo nhanh · #thẻ @hạn !pin · is:active due:today</p>
    <ul class="palette-list" id="pal-results" role="listbox" aria-label="Kết quả lệnh nhanh"></ul>
  </div>
</section>

<div class="toasts" id="toasts" aria-live="polite"></div>

<script type="application/json" id="boot">${boot}</script>
<script type="module" src="/app.js"></script>
</body>
</html>`;
}
