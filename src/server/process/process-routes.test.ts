import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { ApiRoutes, ProcessResult } from "../../shared/protocol";
import { startTestServer, type TestServer } from "../http/test-support";
import { effectiveTimeoutMs } from "./process-routes";
import { runCommand } from "./run-command";

let server: TestServer;
let cookie: string;

beforeAll(async () => {
  server = await startTestServer();
  cookie = await server.enrolledLogin();
});

afterAll(() => server.close());

async function run(request: ApiRoutes["/api/process/run"]["request"]) {
  const response = await server.post("/api/process/run", request, { Cookie: cookie });
  return { status: response.status, body: (await response.json()) as ProcessResult };
}

describe("the route", () => {
  test("runs argv without a shell and answers its output and exit code", async () => {
    const { status, body } = await run({ argv: ["sh", "-c", "echo out; echo err >&2; exit 3"] });

    expect(status).toBe(200);
    expect(body).toEqual({
      exitCode: 3,
      stdout: "out\n",
      stderr: "err\n",
      truncated: false,
      timedOut: false,
    });
  });

  test("shell syntax in an argument stays one literal argument", async () => {
    const { body } = await run({ argv: ["printf", "%s|", "$(id); echo `date`", "*"] });

    expect(body.stdout).toBe("$(id); echo `date`|*|");
  });

  test("runs in the home folder by default", async () => {
    const { body } = await run({ argv: ["pwd"] });

    expect(body.stdout).toBe(`${server.accountHome}\n`);
  });

  test("runs in the given folder", async () => {
    const folder = await mkdtemp(join(server.accountHome, "cwd-"));
    await writeFile(join(folder, "marker"), "");

    const { body } = await run({ argv: ["ls"], cwd: folder });

    expect(body.stdout).toBe("marker\n");
  });

  test("feeds stdin", async () => {
    const { body } = await run({ argv: ["tr", "a-z", "A-Z"], stdin: "shout\n" });

    expect(body.stdout).toBe("SHOUT\n");
  });

  test("a command that cannot be started is 400 not-found with the reason", async () => {
    const response = await server.post(
      "/api/process/run",
      { argv: ["no-such-program-anywhere"] },
      { Cookie: cookie },
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string; code: string };
    expect(body.code).toBe("not-found");
    expect(body.error).toContain("no-such-program-anywhere could not be started");
    expect(body.error).toContain("ENOENT");
  });

  test("a timeout ends the command and says so", async () => {
    const { body } = await run({ argv: ["sleep", "30"], timeoutMs: 200 });

    expect(body).toMatchObject({ exitCode: null, timedOut: true });
  });
});

describe("the runner", () => {
  test("a command that ignores SIGTERM is killed two seconds later", async () => {
    const started = Date.now();

    const result = await runCommand({
      argv: ["bash", "-c", "trap '' TERM; echo ready; exec sleep 30"],
      cwd: "/",
      timeoutMs: 100,
    });

    expect(result).toMatchObject({ exitCode: null, timedOut: true, stdout: "ready\n" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(2000);
  });

  test("output beyond 1 MB per stream is cut and marked truncated", async () => {
    const result = await runCommand({
      argv: ["head", "-c", String(1024 * 1024 + 10), "/dev/zero"],
      cwd: "/",
      timeoutMs: 10_000,
    });

    expect(result.stdout.length).toBe(1024 * 1024);
    expect(result.truncated).toBe(true);
  });

  test("a signal leaves the exit code null", async () => {
    const result = await runCommand({
      argv: ["sh", "-c", "kill -9 $$"],
      cwd: "/",
      timeoutMs: 10_000,
    });

    expect(result.exitCode).toBeNull();
    expect(result.timedOut).toBe(false);
  });

  test.each([
    [undefined, 30_000],
    [500, 500],
    [10_000_000, 300_000],
  ])("a requested timeout of %s runs as %i ms", (requested, effective) => {
    expect(effectiveTimeoutMs(requested)).toBe(effective);
  });
});
