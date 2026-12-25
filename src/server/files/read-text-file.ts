import { open } from "node:fs/promises";
import type { FileContent } from "../../shared/protocol";
import { ApiFailure } from "../http/api/api-failure";

export const maxReadBytes = 4 * 1024 * 1024;
const binaryProbeBytes = 8000;

export async function readTextFile(path: string): Promise<FileContent> {
  const file = await open(path, "r");
  try {
    const facts = await file.stat();
    if (facts.isDirectory()) throw new ApiFailure(400, "is-a-directory", "The path is a folder.");
    if (facts.size > maxReadBytes) throw tooLarge();
    const bytes = await file.readFile();
    if (bytes.length > maxReadBytes) throw tooLarge();
    return { path, text: textOf(bytes), modifiedMs: facts.mtimeMs };
  } finally {
    await file.close();
  }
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
