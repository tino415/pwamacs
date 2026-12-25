import { expect, test as base, type CDPSession, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export function issueEnrollCode(): string {
  const printed = execFileSync("node", ["dist/server/main.js", "enroll"], {
    env: {
      ...process.env,
      PWAMACS_HOME: process.env.PWAMACS_E2E_HOME,
      PWAMACS_ORIGIN: process.env.PWAMACS_E2E_ORIGIN,
    },
    encoding: "utf8",
  });
  const code = /^ {2}(\S+)$/m.exec(printed)?.[1];
  if (!code) throw new Error(`no enroll code in: ${printed}`);
  return code;
}

export interface VirtualAuthenticator {
  devtools: CDPSession;
  authenticatorId: string;
}

export async function addVirtualAuthenticator(page: Page): Promise<VirtualAuthenticator> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  const { authenticatorId } = await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { devtools, authenticatorId };
}

export async function enroll(page: Page): Promise<void> {
  await page.goto(`/enroll?code=${issueEnrollCode()}`);
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(connectionStatus(page)).toHaveText("Connected");
}

export function connectionStatus(page: Page): Locator {
  return page.getByRole("banner").getByRole("status");
}

export function serverAnswers(page: Page): Locator {
  return page.getByText("The server answers.");
}

export async function screenshot(page: Page, name: string): Promise<void> {
  const directory = process.env.PWAMACS_SCREENSHOTS;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: join(directory, `${test.info().project.name}-${name}.png`) });
}

export const test = base.extend<{ loggedIn: Page }>({
  loggedIn: async ({ page }, use) => {
    await logInWithTheWalksPasskey(page);
    await use(page);
  },
});

type StoredPasskey = Awaited<ReturnType<typeof storedPasskeyOf>>;

let walksPasskey: StoredPasskey | undefined;

async function logInWithTheWalksPasskey(page: Page): Promise<void> {
  const authenticator = await addVirtualAuthenticator(page);
  if (walksPasskey === undefined) {
    await enroll(page);
  } else {
    await authenticator.devtools.send("WebAuthn.addCredential", {
      authenticatorId: authenticator.authenticatorId,
      credential: walksPasskey,
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Log in with a passkey" }).click();
    await expect(connectionStatus(page)).toHaveText("Connected");
  }
  walksPasskey = await storedPasskeyOf(authenticator);
}

async function storedPasskeyOf({ devtools, authenticatorId }: VirtualAuthenticator) {
  const { credentials } = await devtools.send("WebAuthn.getCredentials", { authenticatorId });
  return credentials[0];
}

export { expect };
