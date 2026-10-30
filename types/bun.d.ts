declare const Bun: {
  env: Record<string, string | undefined>;
  serve(options: {
    port?: number;
    hostname?: string;
    idleTimeout?: number;
    maxRequestBodySize?: number;
    fetch: (req: Request) => Response | Promise<Response>;
    error?: (err: Error) => Response;
  }): { port: number; hostname: string; url: URL; stop(force?: boolean): void };
  file(path: string): {
    exists(): Promise<boolean>;
    text(): Promise<string>;
    arrayBuffer(): Promise<ArrayBuffer>;
    size: number;
  };
  write(path: string, data: Blob | ArrayBuffer | Uint8Array | string): Promise<number>;
  build(options: {
    entrypoints: string[];
    outdir?: string;
    target?: "browser" | "bun" | "node";
    minify?: boolean;
    sourcemap?: "none" | "inline" | "external";
    naming?: string;
  }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { path: string; kind: string }[];
  }>;
};

declare const process: {
  env: Record<string, string | undefined>;
  exitCode?: number;
};

interface ImportMeta {
  main: boolean;
  dir: string;
  path: string;
}

declare module "bun:sqlite" {
  export type SQLValue = string | number | bigint | boolean | null | Uint8Array;

  export interface Statement<Row = Record<string, unknown>> {
    all(...params: SQLValue[]): Row[];
    get(...params: SQLValue[]): Row | null;
    run(...params: SQLValue[]): { changes: number; lastInsertRowid: number | bigint };
  }

  export class Database {
    constructor(filename?: string, options?: { create?: boolean; readonly?: boolean; strict?: boolean });
    exec(sql: string): void;
    query<Row = Record<string, unknown>>(sql: string): Statement<Row>;
    prepare<Row = Record<string, unknown>>(sql: string): Statement<Row>;
    transaction<T extends (...args: never[]) => unknown>(fn: T): T;
    close(): void;
  }
}

declare module "node:fs" {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined;
  export function readdirSync(path: string): string[];
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function existsSync(path: string): boolean;
  export function statSync(path: string): { size: number; mtimeMs: number; isFile(): boolean; isDirectory(): boolean };
  export function copyFileSync(source: string, destination: string): void;
  export function unlinkSync(path: string): void;
}
