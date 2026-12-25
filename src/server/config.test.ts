import { mkdtemp, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig, preparePrivateHome } from "./config";

test("defaults listen on the loopback and derive the origin from the port", () => {
  expect(loadConfig({})).toEqual({
    home: join(homedir(), ".local/share/pwamacs"),
    listen: { host: "127.0.0.1", port: 7492 },
    origin: "http://localhost:7492",
    relyingPartyId: "localhost",
    secureCookies: false,
  });
});

test("an https origin sets the relying party to its host and asks for secure cookies", () => {
  const config = loadConfig({
    PWAMACS_LISTEN: "0.0.0.0:9000",
    PWAMACS_ORIGIN: "https://pwamacs.example.net",
    PWAMACS_HOME: "/srv/pwamacs",
  });

  expect(config).toEqual({
    home: "/srv/pwamacs",
    listen: { host: "0.0.0.0", port: 9000 },
    origin: "https://pwamacs.example.net",
    relyingPartyId: "pwamacs.example.net",
    secureCookies: true,
  });
});

test("a malformed listen address or origin is refused", () => {
  expect(() => loadConfig({ PWAMACS_LISTEN: "7492" })).toThrow("PWAMACS_LISTEN");
  expect(() => loadConfig({ PWAMACS_ORIGIN: "localhost:7492" })).toThrow("PWAMACS_ORIGIN");
  expect(() => loadConfig({ PWAMACS_ORIGIN: "http://localhost:7492/app" })).toThrow(
    "PWAMACS_ORIGIN",
  );
});

test("the home directory is created private", async () => {
  const home = join(await mkdtemp(join(tmpdir(), "pwamacs-config-")), "a/b");
  await preparePrivateHome(home);

  expect((await stat(home)).mode & 0o777).toBe(0o700);
});
