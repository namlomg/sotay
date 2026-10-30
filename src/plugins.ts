import { readdirSync } from "node:fs";
import type { Note } from "./shared/types.ts";

export type Plugin = {
  name?: string;
  onNoteSaved?: (note: Note) => void | Promise<void>;
  onNoteDeleted?: (id: number) => void | Promise<void>;
  onStartup?: () => void | Promise<void>;
};

type LoadedPlugin = { name: string; plugin: Plugin };

const loaded: LoadedPlugin[] = [];
const errors: string[] = [];

export async function loadPlugins(directory = "plugins"): Promise<void> {
  if (loaded.length > 0) return;
  let names: string[] = [];
  try {
    names = readdirSync(directory);
  } catch {
    return;
  }

  for (const name of names) {
    if (!/\.(ts|js|mjs)$/i.test(name) || name.startsWith("_")) continue;
    try {
      const module = (await import(`../${directory}/${name}`)) as { default?: Plugin };
      if (!module.default || typeof module.default !== "object") continue;
      loaded.push({ name: module.default.name ?? name.replace(/\.[^.]+$/, ""), plugin: module.default });
    } catch (error) {
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  for (const item of loaded) {
    try {
      await item.plugin.onStartup?.();
    } catch (error) {
      errors.push(`${item.name} onStartup: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export function pluginInfo(): { plugins: string[]; errors: string[] } {
  return { plugins: loaded.map((item) => item.name), errors };
}

export async function emitNoteSaved(note: Note): Promise<void> {
  for (const item of loaded) {
    try {
      await item.plugin.onNoteSaved?.(note);
    } catch (error) {
      errors.push(`${item.name} onNoteSaved: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export async function emitNoteDeleted(id: number): Promise<void> {
  for (const item of loaded) {
    try {
      await item.plugin.onNoteDeleted?.(id);
    } catch (error) {
      errors.push(`${item.name} onNoteDeleted: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
