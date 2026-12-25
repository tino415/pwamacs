import { expect, test, vi } from "vitest";
import { ApiFailure, failureOf } from "./api-failure";

function systemError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: something`), { code });
}

test.each([
  ["ENOENT", 404, "not-found"],
  ["ENOTDIR", 400, "not-a-directory"],
  ["EISDIR", 400, "is-a-directory"],
  ["EEXIST", 409, "exists"],
  ["ENOTEMPTY", 409, "not-empty"],
  ["EACCES", 403, "permission-denied"],
  ["EPERM", 403, "permission-denied"],
])("%s becomes %i %s", (code, status, apiCode) => {
  const failure = failureOf(systemError(code));

  expect(failure.status).toBe(status);
  expect(failure.code).toBe(apiCode);
  expect(failure.message).toMatch(/^[A-Z].*\.$/);
});

test("any other error is 500 failed and does not leak its message", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

  const failure = failureOf(systemError("EIO"));

  expect(failure.toBody()).toEqual({ error: "The operation failed.", code: "failed" });
  expect(failure.status).toBe(500);
  logged.mockRestore();
});

test("an api failure is kept as it is", () => {
  const failure = new ApiFailure(409, "changed-on-disk", "Changed.");

  expect(failureOf(failure)).toBe(failure);
});
