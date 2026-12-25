import { randomBytes } from "node:crypto";
import type { Stats } from "node:fs";
import { chmod, lstat, readlink, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { ExpectedOnDisk, WrittenFile } from "../../shared/protocol";
import { ApiFailure } from "../http/api/api-failure";

export const maxWriteBodyBytes = 8 * 1024 * 1024;
const maxLinkHops = 40;

export interface TextWrite {
  path: string;
  text: string;
  expectedModifiedMs?: ExpectedOnDisk;
}

export async function writeTextFile({
  path,
  text,
  expectedModifiedMs,
}: TextWrite): Promise<WrittenFile> {
  const target = await followLinks(path);
  const current = await statIfPresent(target);
  if (current?.isDirectory()) throw new ApiFailure(400, "is-a-directory", "The path is a folder.");
  checkExpectation(current, expectedModifiedMs);
  await replaceAtomically(target, text, current);
  return { path, modifiedMs: (await stat(target)).mtimeMs };
}

function checkExpectation(current: Stats | undefined, expected: ExpectedOnDisk | undefined): void {
  if (expected === "absent" && current) {
    throw new ApiFailure(409, "exists", "The file already exists.");
  }
  if (typeof expected === "number" && current?.mtimeMs !== expected) {
    throw new ApiFailure(409, "changed-on-disk", "The file changed on disk since it was read.");
  }
}

async function replaceAtomically(target: string, text: string, current: Stats | undefined) {
  const temporary = join(
    dirname(target),
    `.${basename(target)}.${randomBytes(6).toString("hex")}.pwamacs-tmp`,
  );
  try {
    await writeFile(temporary, text, { flag: "wx" });
    if (current) await chmod(temporary, current.mode & 0o7777);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

async function followLinks(path: string): Promise<string> {
  let current = path;
  for (let hop = 0; hop < maxLinkHops; hop += 1) {
    const facts = await lstatIfPresent(current);
    if (!facts?.isSymbolicLink()) return current;
    current = resolve(dirname(current), await readlink(current));
  }
  throw new ApiFailure(400, "invalid-path", "The path has too many symbolic links.");
}

async function statIfPresent(path: string): Promise<Stats | undefined> {
  return stat(path).catch(undefinedWhenMissing);
}

async function lstatIfPresent(path: string): Promise<Stats | undefined> {
  return lstat(path).catch(undefinedWhenMissing);
}

function undefinedWhenMissing(error: NodeJS.ErrnoException): undefined {
  if (error.code === "ENOENT") return undefined;
  throw error;
}
