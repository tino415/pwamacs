import type { ApiError, ApiErrorCode } from "../../../shared/protocol";

export type FailureStatus = 400 | 403 | 404 | 409 | 500;

export class ApiFailure extends Error {
  constructor(
    readonly status: FailureStatus,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }

  toBody(): ApiError {
    return { error: this.message, code: this.code };
  }
}

export function invalidRequest(message: string): ApiFailure {
  return new ApiFailure(400, "invalid-request", message);
}

export function failureOf(error: unknown): ApiFailure {
  if (error instanceof ApiFailure) return error;
  const known = systemFailures[systemCodeOf(error)];
  if (known) return new ApiFailure(...known);
  console.error("pwamacs:", error instanceof Error ? error.message : error);
  return new ApiFailure(500, "failed", "The operation failed.");
}

const systemFailures: Record<string, [FailureStatus, ApiErrorCode, string]> = {
  ENOENT: [404, "not-found", "No such file or folder."],
  ENOTDIR: [400, "not-a-directory", "A part of the path is not a folder."],
  EISDIR: [400, "is-a-directory", "The path is a folder."],
  EEXIST: [409, "exists", "The path already exists."],
  ERR_FS_CP_EEXIST: [409, "exists", "The path already exists."],
  ENOTEMPTY: [409, "not-empty", "The folder is not empty."],
  EACCES: [403, "permission-denied", "Permission denied."],
  EPERM: [403, "permission-denied", "Operation not permitted."],
  ERR_FS_CP_EINVAL: [400, "invalid-path", "A folder cannot be copied into itself."],
  EINVAL: [400, "invalid-path", "A folder cannot be moved into itself."],
};

function systemCodeOf(error: unknown): string {
  if (typeof error !== "object" || error === null || !("code" in error)) return "";
  return typeof error.code === "string" ? error.code : "";
}
