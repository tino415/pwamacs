import { hostname, userInfo } from "node:os";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startTestServer, type TestServer } from "../http/test-support";

let server: TestServer;
let cookie: string;

beforeAll(async () => {
  server = await startTestServer();
  cookie = await server.enrolledLogin();
});

afterAll(() => server.close());

test("answers the home, user, host and login shell", async () => {
  const response = await server.post("/api/machine", {}, { Cookie: cookie });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    home: server.accountHome,
    user: userInfo().username,
    host: hostname(),
    shell: "/bin/bash",
  });
});
