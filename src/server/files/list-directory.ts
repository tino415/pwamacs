import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type { DirectoryListing, FileEntry } from "../../shared/protocol";
import { entryAt } from "./file-entry";

export async function listDirectory(path: string): Promise<DirectoryListing> {
  const names = await readdir(path);
  const entries = await Promise.all(names.map((name) => entryUnlessVanished(path, name)));
  return {
    path,
    entries: entries
      .filter((entry): entry is FileEntry => entry !== undefined)
      .sort((a, b) => compareNames(a.name, b.name)),
  };
}

export async function statPath(path: string): Promise<FileEntry & { path: string }> {
  return { ...(await entryAt(path, basename(path) || path)), path };
}

async function entryUnlessVanished(folder: string, name: string): Promise<FileEntry | undefined> {
  try {
    return await entryAt(join(folder, name), name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function compareNames(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
