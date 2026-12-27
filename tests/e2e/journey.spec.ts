import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * End-to-end journey covering the 8 acceptance scenarios.
 *
 * Runs against a live app + Supabase project. Every user is created by the test
 * itself with a unique suffix; nothing is seeded or faked.
 *
 *  S1  Sign up with a unique lowercase username and land on /chats
 *  S2  Protected pages redirect signed-out visitors to /login
 *  S3  A second account cannot take an existing username (case-insensitive)
 *  S4  Sign out, then sign back in with the same credentials
 *  S5  Find a user by username (no email shown), start a direct chat, and
 *      deliver a message to the other user in real time without a reload
 *  S6  Message text containing HTML is rendered as plain text
 *  S7  An executable attachment is rejected by the server
 *  S8  Calls fail safe when LiveKit is not configured (no call is started)
 */

const TAG = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

type Account = { displayName: string; username: string; email: string; password: string };

function makeAccount(label: string): Account {
  const username = `e2e_${label}_${TAG}`.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  return {
    displayName: `E2E ${label} ${TAG}`,
    username,
    email: `${username}@example.test`,
    password: `Test-${TAG}-pass`,
  };
}

async function signUp(page: Page, a: Account) {
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(a.displayName);
  await page.getByLabel("Username").fill(a.username);
  await page.getByLabel("Email").fill(a.email);
  await page.getByLabel("Password").fill(a.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/chats/, { timeout: 60_000 });
}

async function signIn(page: Page, a: Account) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(a.email);
  await page.getByLabel("Password").fill(a.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chats/, { timeout: 60_000 });
}

async function newContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext();
}

test.describe.serial("webMedia journey", () => {
  const alice = makeAccount("alice");
  const bob = makeAccount("bob");
  let aliceCtx: BrowserContext;
  let bobCtx: BrowserContext;
  let alicePage: Page;
  let bobPage: Page;

  test("S1 sign up creates an account and lands on /chats", async ({ browser }) => {
    aliceCtx = await newContext(browser);
    alicePage = await aliceCtx.newPage();
    await signUp(alicePage, alice);
    await expect(alicePage.getByRole("button", { name: "New conversation" })).toBeVisible();
  });

  test("S2 protected pages redirect signed-out visitors to /login", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await page.goto("/chats");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });

  test("S3 duplicate username is rejected", async ({ browser }) => {
    const ctx = await newContext(browser);
    const page = await ctx.newPage();
    await page.goto("/signup");
    await page.getByLabel("Display name").fill("Impostor");
    await page.getByLabel("Username").fill(alice.username.toUpperCase());
    await page.getByLabel("Email").fill(`dup_${TAG}@example.test`);
    await page.getByLabel("Password").fill(`Test-${TAG}-pass`);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText(/taken|already|in use/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page).not.toHaveURL(/\/chats/);
    await ctx.close();
  });

  test("S4 sign out, then sign back in", async ({ browser }) => {
    await alicePage.getByRole("button", { name: "Sign out" }).click();
    await expect(alicePage).toHaveURL(/\/login/, { timeout: 60_000 });
    await signIn(alicePage, alice);
  });

  test("S5 search by username, start a direct chat, deliver a message in real time", async ({ browser }) => {
    // Bob signs up in his own browser context.
    bobCtx = await newContext(browser);
    bobPage = await bobCtx.newPage();
    await signUp(bobPage, bob);

    // Alice searches for Bob by username; the result shows display name only, never email.
    await alicePage.getByRole("button", { name: "New conversation" }).click();
    await alicePage.locator("#user-search").fill(bob.username);
    const result = alicePage.getByRole("list", { name: "Search results" });
    await expect(result).toContainText(bob.displayName, { timeout: 30_000 });
    await expect(result).not.toContainText(bob.email);
    await result.getByRole("button", { name: `Message ${bob.displayName}` }).click();
    await expect(alicePage).toHaveURL(/\/chats\/[0-9a-f-]{36}/, { timeout: 60_000 });

    // Alice sends a first message, then Bob opens the chat from his list.
    await alicePage.locator("#composer").fill(`hello from alice ${TAG}`);
    await alicePage.keyboard.press("Enter");
    await expect(alicePage.getByText(`hello from alice ${TAG}`)).toBeVisible({ timeout: 30_000 });

    await bobPage.goto("/chats");
    await bobPage.getByRole("navigation", { name: "Conversations" }).getByText(alice.displayName).first().click();
    await expect(bobPage.getByText(`hello from alice ${TAG}`)).toBeVisible({ timeout: 60_000 });
    const bobChatUrl = bobPage.url();

    // Bob stays on the open chat; Alice sends again. Bob must see it WITHOUT reloading.
    await alicePage.locator("#composer").fill(`realtime ping ${TAG}`);
    await alicePage.keyboard.press("Enter");
    await expect(bobPage.getByText(`realtime ping ${TAG}`)).toBeVisible({ timeout: 30_000 });
    expect(bobPage.url()).toBe(bobChatUrl);
  });

  test("S6 HTML in a message is rendered as text, not executed", async () => {
    const payload = `<img src="x" onerror="window.__xss=1"> <b>bold?</b> ${TAG}`;
    await alicePage.locator("#composer").fill(payload);
    await alicePage.keyboard.press("Enter");
    await expect(alicePage.getByText(payload, { exact: true })).toBeVisible({ timeout: 30_000 });
    expect(await alicePage.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? null)).toBeNull();
    expect(await alicePage.locator('img[src="x"]').count()).toBe(0);
    expect(await alicePage.locator("b", { hasText: "bold?" }).count()).toBe(0);
  });

  test("S7 an executable attachment is rejected by the server", async () => {
    await alicePage.locator("#attachment-input").setInputFiles({
      name: "payload.exe",
      mimeType: "application/x-msdownload",
      buffer: Buffer.from("MZ\x90\x00\x03\x00\x00\x00", "binary"),
    });
    await expect(alicePage.getByText(/not allowed/i).first()).toBeVisible({ timeout: 30_000 });
  });

  test("S8 calls fail safe when LiveKit is not configured", async () => {
    const voice = alicePage.getByRole("button", { name: "Start voice call" });
    await voice.click();
    await expect(alicePage.getByText(/Calls are not set up/i).first()).toBeVisible({ timeout: 30_000 });
    // No call UI should appear, and no call row should be created.
    await expect(alicePage.getByRole("dialog", { name: /call/i })).toHaveCount(0);
  });

  test.afterAll(async () => {
    await aliceCtx?.close();
    await bobCtx?.close();
  });
});
