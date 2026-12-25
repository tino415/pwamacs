import {
  addVirtualAuthenticator,
  connectionStatus,
  enroll,
  expect,
  screenshot,
  serverAnswers,
  test,
} from "./support";

test("enrolling a passkey lands on the main screen, which the server answers", async ({ page }) => {
  await addVirtualAuthenticator(page);
  const pong = page
    .waitForEvent("websocket")
    .then(
      (socket) =>
        new Promise<string>((resolve) =>
          socket.on("framereceived", ({ payload }) => resolve(String(payload))),
        ),
    );
  await enroll(page);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("pwamacs");
  await expect(serverAnswers(page)).toBeVisible();
  expect(JSON.parse(await pong)).toEqual({ type: "pong" });
  await screenshot(page, "main");
});

test("logging out and in again", async ({ page }) => {
  await addVirtualAuthenticator(page);
  await enroll(page);

  await expect(page.getByText(/^Build \S+/)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();

  const logIn = page.getByRole("button", { name: "Log in with a passkey" });
  await expect(logIn).toBeVisible();
  await screenshot(page, "login");
  await logIn.click();
  await expect(connectionStatus(page)).toHaveText("Connected");
  await expect(serverAnswers(page)).toBeVisible();
});

test("a wrong enroll code is refused", async ({ page }) => {
  await addVirtualAuthenticator(page);
  await page.goto("/enroll");
  await page.getByRole("textbox", { name: "Enroll code" }).fill("WRONG-CODE-1234");
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "This code is wrong or has expired. Run pwamacs enroll on the machine for a new one.",
  );
  await screenshot(page, "enroll-refused");
});
