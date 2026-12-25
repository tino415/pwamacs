import type { ExpectedOnDisk } from "../../shared/protocol";
import type { Account } from "../account";
import { invalidRequest } from "../http/api/api-failure";
import type { ApiRouter } from "../http/api/api-router";
import { booleanField, stringField, type Fields } from "../http/api/request-fields";
import { listDirectory, statPath } from "./list-directory";
import { copyPath, deletePath, makeDirectory, renamePath } from "./path-changes";
import { readTextFile } from "./read-text-file";
import { resolveRequestPath } from "./request-path";
import { maxWriteBodyBytes, writeTextFile } from "./write-text-file";

export function addFileRoutes(router: ApiRouter, { home }: Account): ApiRouter {
  const at = (path: string) => resolveRequestPath(path, home);
  const onePath = (fields: Fields) => ({ path: stringField(fields, "path") });
  const fromTo = (fields: Fields) => ({
    from: stringField(fields, "from"),
    to: stringField(fields, "to"),
  });

  return router
    .add("/api/files/list", { parse: onePath, handle: ({ path }) => listDirectory(at(path)) })
    .add("/api/files/stat", { parse: onePath, handle: ({ path }) => statPath(at(path)) })
    .add("/api/files/read", { parse: onePath, handle: ({ path }) => readTextFile(at(path)) })
    .add("/api/files/write", {
      maxBodyBytes: maxWriteBodyBytes,
      parse: (fields) => ({
        path: stringField(fields, "path"),
        text: stringField(fields, "text"),
        expectedModifiedMs: expectedOnDisk(fields.expectedModifiedMs),
      }),
      handle: (request) => writeTextFile({ ...request, path: at(request.path) }),
    })
    .add("/api/files/make-directory", {
      parse: onePath,
      handle: async ({ path }) => {
        await makeDirectory(at(path));
        return { path: at(path) };
      },
    })
    .add("/api/files/rename", {
      parse: fromTo,
      handle: async ({ from, to }) => {
        await renamePath(at(from), at(to), home);
        return { path: at(to) };
      },
    })
    .add("/api/files/copy", {
      parse: fromTo,
      handle: async ({ from, to }) => {
        await copyPath(at(from), at(to));
        return { path: at(to) };
      },
    })
    .add("/api/files/delete", {
      parse: (fields) => ({ ...onePath(fields), recursive: booleanField(fields, "recursive") }),
      handle: async ({ path, recursive }) => {
        await deletePath(at(path), recursive, home);
        return { path: at(path) };
      },
    });
}

function expectedOnDisk(value: unknown): ExpectedOnDisk | undefined {
  if (value === undefined || value === "absent") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw invalidRequest('expectedModifiedMs must be a number or "absent".');
}
