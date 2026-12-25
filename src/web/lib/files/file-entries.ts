import type { FileEntry } from "../../../shared/protocol";

export type FilesSort = "name" | "modified" | "size";

export const sortCycle: readonly FilesSort[] = ["name", "modified", "size"];

export function isFilesSort(value: unknown): value is FilesSort {
  return sortCycle.includes(value as FilesSort);
}

export function nextSort(sort: FilesSort): FilesSort {
  return sortCycle[(sortCycle.indexOf(sort) + 1) % sortCycle.length]!;
}

export function isFolder(entry: FileEntry): boolean {
  return (
    entry.kind === "directory" || (entry.kind === "symlink" && entry.targetKind === "directory")
  );
}

export function isHidden(entry: FileEntry): boolean {
  return entry.name.startsWith(".");
}

export function sortedEntries(entries: readonly FileEntry[], sort: FilesSort): FileEntry[] {
  return [...entries].sort((a, b) => foldersFirst(a, b) || bySort[sort](a, b) || byName(a, b));
}

const bySort: Record<FilesSort, (a: FileEntry, b: FileEntry) => number> = {
  name: byName,
  modified: (a, b) => b.modifiedMs - a.modifiedMs,
  size: (a, b) => b.size - a.size,
};

function foldersFirst(a: FileEntry, b: FileEntry): number {
  return Number(isFolder(b)) - Number(isFolder(a));
}

function byName(a: FileEntry, b: FileEntry): number {
  return a.name.localeCompare(b.name);
}
