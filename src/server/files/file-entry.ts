import type { Stats } from "node:fs";
import { lstat, readlink, stat } from "node:fs/promises";
import type { FileEntry, FileKind } from "../../shared/protocol";

export async function entryAt(path: string, name: string): Promise<FileEntry> {
  const facts = await lstat(path);
  const entry: FileEntry = {
    name,
    kind: kindOf(facts),
    size: facts.size,
    modifiedMs: facts.mtimeMs,
    mode: facts.mode & 0o7777,
  };
  if (!facts.isSymbolicLink()) return entry;
  return { ...entry, linkTarget: await readlink(path), targetKind: await targetKindOf(path) };
}

export function kindOf(facts: Stats): FileKind {
  if (facts.isFile()) return "file";
  if (facts.isDirectory()) return "directory";
  if (facts.isSymbolicLink()) return "symlink";
  return "other";
}

async function targetKindOf(path: string): Promise<FileKind | "missing"> {
  try {
    return kindOf(await stat(path));
  } catch {
    return "missing";
  }
}
