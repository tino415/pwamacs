import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { ApiPath } from "../../../shared/protocol";
import { startTestServer, testOrigin, type TestServer } from "../test-support";

let server: TestServer;
let cookie: string;

beforeAll(async () => {
  server = await startTestServer();
  cookie = await server.enrolledLogin();
});

afterAll(() => server.close());

const routeGroups: [string, ApiPath, unknown][] = [
  ["machine", "/api/machine", {}],
  ["files", "/api/files/list", { path: "~" }],
  ["files", "/api/files/write", { path: "~/guarded.txt", text: "x" }],
  ["files", "/api/files/delete", { path: "~/guarded.txt", recursive: true }],
  ["process", "/api/process/run", { argv: ["true"] }],
  ["terminals", "/api/terminals/cwd", { id: "t1" }],
];

describe.each(routeGroups)("the %s route %s", (_group, path, body) => {
  test("refuses a request without a login with 401", async () => {
    const response = await server.post(path, body);

    expect(response.status).toBe(401);
  });

  test("refuses a request from a foreign origin with 403, even with a login", async () => {
    const response = await server.post(path, body, { Cookie: cookie, Origin: "http://evil.test" });

    expect(response.status).toBe(403);
  });
});

describe("request bodies", () => {
  test("a body that is not JSON is invalid-request", async () => {
    const response = await fetch(server.url + "/api/files/list", {
      method: "POST",
      headers: { Origin: testOrigin, Cookie: cookie },
      body: "{",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "The body must be JSON.",
      code: "invalid-request",
    });
  });

  test.each([
    ["an array", "/api/files/list", []],
    ["a missing field", "/api/files/list", {}],
    ["a field of the wrong type", "/api/files/read", { path: 5 }],
    ["a missing recursive flag", "/api/files/delete", { path: "~/x" }],
    [
      "a wrong expectation",
      "/api/files/write",
      { path: "~/x", text: "", expectedModifiedMs: "now" },
    ],
    ["an empty argv", "/api/process/run", { argv: [] }],
    ["an argv with a number", "/api/process/run", { argv: ["echo", 1] }],
    ["a timeout that is text", "/api/process/run", { argv: ["true"], timeoutMs: "5" }],
    ["a terminal id with a slash", "/api/terminals/cwd", { id: "a/b" }],
  ] as const)("%s is 400 invalid-request", async (_name, path, body) => {
    const response = await server.post(path, body, { Cookie: cookie });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("invalid-request");
  });

  test("a body over 64 KB is refused on routes other than write", async () => {
    const response = await server.post(
      "/api/files/list",
      { path: "~", padding: "x".repeat(70 * 1024) },
      { Cookie: cookie },
    );

    expect(response.status).toBe(413);
  });
});
