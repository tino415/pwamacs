import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { FileContent } from "../../shared/protocol";
import { ApiFailure } from "../http/api/api-failure";

export const maxReadBytes = 4 * 1024 * 1024;
const binaryProbeBytes = 8000;

export async function readTextFile(path: string): Promise<FileContent> {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const facts = await file.stat();
    if (facts.isDirectory()) throw new ApiFailure(400, "is-a-directory", "The path is a folder.");
    if (!facts.isFile())
      throw new ApiFailure(400, "invalid-path", "The path is not a regular file.");
    if (facts.size > maxReadBytes) throw tooLarge();
    const bytes = await readAtMost(file, maxReadBytes + 1);
    if (bytes.length > maxReadBytes) throw tooLarge();
    return { path, text: textOf(bytes), modifiedMs: facts.mtimeMs };
  } finally {
    await file.close();
  }
}

async function readAtMost(file: FileHandle, limit: number): Promise<Buffer> {
  const buffer = Buffer.allocUnsafe(limit);
  let filled = 0;
  while (filled < limit) {
    const { bytesRead } = await file.read(buffer, filled, limit - filled, filled);
    if (bytesRead === 0) break;
    filled += bytesRead;
  }
  return buffer.subarray(0, filled);
}

function textOf(bytes: Buffer): string {
  if (bytes.subarray(0, binaryProbeBytes).includes(0)) throw binary();
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw binary();
  }
}

function tooLarge(): ApiFailure {
  return new ApiFailure(400, "too-large", "The file is larger than 4 MB.");
}

function binary(): ApiFailure {
  return new ApiFailure(400, "binary", "The file is not UTF-8 text.");
}
