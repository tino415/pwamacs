import { expect, test } from "vitest";
import { composeServerParts } from "./composition";

test("the socket answers pings and drives terminals", () => {
  const handled = composeServerParts().features.flatMap((feature) => feature.handles);

  expect(handled).toEqual([
    "ping",
    "terminal.open",
    "terminal.input",
    "terminal.resize",
    "terminal.detach",
    "terminal.close",
    "terminal.list",
  ]);
});

test("the api serves the machine, files, commands and terminal folders", () => {
  const paths = composeServerParts().api.routes.routes.map((route) => route.path);

  expect(paths).toEqual([
    "/api/machine",
    "/api/files/list",
    "/api/files/stat",
    "/api/files/read",
    "/api/files/write",
    "/api/files/make-directory",
    "/api/files/rename",
    "/api/files/copy",
    "/api/files/delete",
    "/api/process/run",
    "/api/terminals/cwd",
  ]);
});
