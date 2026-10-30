export type Filter = "all" | "active" | "done" | "archived" | "trash";
export type Sort = "pinned" | "updated" | "created" | "title";
export type DueFilter = "overdue" | "today" | "week" | "none";

export type Note = {
  id: number;
  title: string;
  body: string;
  bodyText: string;
  tags: string[];
  done: boolean;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  archivedAt: string | null;
  dueAt: string | null;
  vault: boolean;
  attachments: Attachment[];
  snippet: string | null;
};

export type Attachment = {
  id: number;
  noteId: number;
  name: string;
  mime: string;
  size: number;
  createdAt: string;
};

export type NoteInput = {
  title?: string;
  body?: string;
  tags?: string[];
  done?: boolean;
  pinned?: boolean;
  dueAt?: string | null;
  vault?: boolean;
};

export type TagCount = { name: string; count: number };

export type Task = {
  noteId: number;
  noteTitle: string;
  index: number;
  text: string;
  done: boolean;
};

export type NoteVersion = {
  id: number;
  noteId: number;
  title: string;
  body: string;
  bodyText: string;
  tags: string[];
  done: boolean;
  pinned: boolean;
  dueAt: string | null;
  vault: boolean;
  createdAt: string;
};

export type Stats = { total: number; active: number; done: number; archived: number; trash: number };

export type ListOptions = {
  q?: string;
  filter?: Filter;
  tag?: string | null;
  sort?: Sort;
  pinned?: boolean;
  due?: DueFilter | null;
};

export const FILTERS: readonly Filter[] = ["all", "active", "done", "archived", "trash"];
export const SORTS: readonly Sort[] = ["pinned", "updated", "created", "title"];

export function isFilter(value: unknown): value is Filter {
  return value === "all" || value === "active" || value === "done" || value === "archived" || value === "trash";
}

export function isSort(value: unknown): value is Sort {
  return value === "pinned" || value === "updated" || value === "created" || value === "title";
}

export function isDueFilter(value: unknown): value is DueFilter {
  return value === "overdue" || value === "today" || value === "week" || value === "none";
}
