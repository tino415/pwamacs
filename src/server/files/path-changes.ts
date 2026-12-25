import { cp, lstat, mkdir, rename, rm, rmdir, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { ApiFailure } from "../http/api/api-failure";
import { invalidPath } from "./request-path";

export async function makeDirectory(path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await mkdir(path);
}

export async function renamePath(from: string, to: string, home: string): Promise<void> {
  refuseTheHomeFolder(from, home);
  await refuseExisting(to);
  try {
    await rename(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await copyTree(from, to);
    await rm(from, { recursive: true });
  }
}

export async function copyPath(from: string, to: string): Promise<void> {
  await refuseExisting(to);
  await copyTree(from, to);
}

export async function deletePath(path: string, recursive: boolean, home: string): Promise<void> {
  refuseTheHomeFolder(path, home);
  const facts = await lstat(path);
  if (!facts.isDirectory()) return unlink(path);
  if (recursive) return rm(path, { recursive: true });
  return rmdir(path);
}

function refuseTheHomeFolder(path: string, home: string): void {
  if (holdsTheHomeFolder(path, home))
    throw invalidPath("The home folder and the folders above it are kept.");
}

export function holdsTheHomeFolder(path: string, home: string): boolean {
  const folder = path.endsWith("/") ? path : `${path}/`;
  return `${home}/`.startsWith(folder);
}

async function refuseExisting(path: string): Promise<void> {
  const exists = await lstat(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
  if (exists) throw new ApiFailure(409, "exists", "The destination already exists.");
}

function copyTree(from: string, to: string): Promise<void> {
  return cp(from, to, {
    recursive: true,
    errorOnExist: true,
    force: false,
    preserveTimestamps: true,
    verbatimSymlinks: true,
  });
}
