import type { Account } from "../account";
import { invalidRequest } from "../http/api/api-failure";
import type { ApiRouter } from "../http/api/api-router";
import {
  optionalNumberField,
  optionalStringField,
  stringArrayField,
  type Fields,
} from "../http/api/request-fields";
import { resolveRequestPath } from "../files/request-path";
import { runCommand } from "./run-command";

const defaultTimeoutMs = 30_000;
const maxTimeoutMs = 300_000;

export function addProcessRoutes(router: ApiRouter, { home }: Account): ApiRouter {
  return router.add("/api/process/run", {
    parse: parseRun,
    handle: ({ argv, cwd, stdin, timeoutMs }) =>
      runCommand({
        argv,
        cwd: cwd === undefined ? home : resolveRequestPath(cwd, home),
        stdin,
        timeoutMs: effectiveTimeoutMs(timeoutMs),
      }),
  });
}

export function effectiveTimeoutMs(requested: number | undefined): number {
  return Math.min(requested ?? defaultTimeoutMs, maxTimeoutMs);
}

function parseRun(fields: Fields) {
  const argv = stringArrayField(fields, "argv");
  if (argv.length === 0 || argv[0] === "") throw invalidRequest("argv needs a program to run.");
  if (argv.some((argument) => argument.includes("\0"))) {
    throw invalidRequest("argv cannot contain a NUL character.");
  }
  const timeoutMs = optionalNumberField(fields, "timeoutMs");
  if (timeoutMs !== undefined && timeoutMs <= 0) {
    throw invalidRequest("timeoutMs must be above zero.");
  }
  return {
    argv,
    cwd: optionalStringField(fields, "cwd"),
    stdin: optionalStringField(fields, "stdin"),
    timeoutMs,
  };
}
