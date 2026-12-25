import { isAbsolute, resolve } from "node:path";
import { ApiFailure } from "../http/api/api-failure";

export function resolveRequestPath(text: string, home: string): string {
  if (text.includes("\0")) throw invalidPath("A path cannot contain a NUL character.");
  if (text === "~") return home;
  if (text.startsWith("~/")) return resolve(home, text.slice(2));
  if (isAbsolute(text)) return resolve(text);
  throw invalidPath("A path must be absolute or start with ~/.");
}

export function invalidPath(message: string): ApiFailure {
  return new ApiFailure(400, "invalid-path", message);
}
