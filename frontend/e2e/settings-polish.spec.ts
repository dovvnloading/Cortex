import type { CortexSettings } from "../../contracts/cortex-api";
import { expect, test, type Page } from "./fixtures";

/** These routes own all writes; the tests never use a real user's settings. */
async function openSettings(page: Page, initialMemos: string[] = []) {
  let settings: CortexSettings = {
    revision: 1,
    appearance: { theme: "dark" },
    models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
    generation: { temperature: 0.7, num_ctx: 4096, seed: -1 },
    memory: { enabled: true },
    translation: { enabled: false },
  };
  let memos = [...initialMemos];
  const settingsWrites: CortexSettings[] = [];
  const memoryWrites: Array<{ memos: string[]; expected_memos: string[] }> = [];

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/session/exchange", (route) => route.fulfill({
    json: { session_token: "session-settings-polish", expires_at: "2099-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/system", (route) => route.fulfill({
    json: { api_version: "v1", status: "ok", preview: true, session_required: true, started_at: "2026-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/chats", (route) => route.fulfill({
    json: [{ id: "polish-thread", title: "A saved conversation", timestamp: "2026-01-01T00:00:00Z" }],
  }));
  await page.route("**/api/v1/settings", async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as { settings: CortexSettings };
      settings = { ...body.settings, revision: (settings.revision ?? 0) + 1 };
      settingsWrites.push(settings);
    }
    await route.fulfill({ json: { source: "sqlite", settings, present_keys: [], invalid_keys: [] } });
  });
  await page.route("**/api/v1/memories", async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as { memos: string[]; expected_memos: string[] };
      memoryWrites.push(body);
      memos = body.memos.map((memo) => memo.trim()).filter(Boolean);
    }
    await route.fulfill({ json: { memos } });
  });
  await page.route("**/api/v1/models", (route) => route.fulfill({
    json: {
      required_models: [], optional_models: [], installed_models: ["local-chat:7b"],
      missing_models: [], optional_missing_models: [], models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected to local runtime." },
    },
  }));
  await page.route("**/api/v1/cloud/providers", (route) => route.fulfill({
    json: { providers: [{ id: "openai", label: "OpenAI", configured: false, setup: "Configure this provider on the computer running Cortex." }] },
  }));
  await page.goto("/settings#bootstrap=launcher-token");
  await expect(page.getByRole("heading", { name: "Settings", level: 2 })).toBeVisible();
  return { settingsWrites, memoryWrites };
}

async function expectPaneFits(page: Page) {
  const pane = page.locator(".settings-pane");
  expect(await pane.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

test("settings uses the available pane width when an 800px window keeps the library open", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await openSettings(page);
  await expect(page.getByRole("button", { name: "Hide chat history" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Chat history" })).toBeVisible();
  await page.getByRole("button", { name: "AI Model", exact: true }).click();

  const categories = await page.getByRole("navigation", { name: "Settings categories" }).getByRole("button").evaluateAll((buttons) => (
    buttons.map((button) => ({ x: button.getBoundingClientRect().x, y: button.getBoundingClientRect().y }))
  ));
  expect(Math.max(...categories.map(({ y }) => y)) - Math.min(...categories.map(({ y }) => y))).toBeLessThanOrEqual(1);
  expect(categories.at(-1)!.x).toBeGreaterThan(categories[0].x);

  const fields = page.locator(".settings-range-grid .range-field");
  await expect(fields).toHaveCount(4);
  const geometry = await fields.evaluateAll((items) => items.map((item) => {
    const bounds = item.getBoundingClientRect();
    return { x: bounds.x, width: bounds.width };
  }));
  expect(Math.min(...geometry.map(({ width }) => width))).toBeGreaterThanOrEqual(200);
  expect(Math.max(...geometry.map(({ x }) => x)) - Math.min(...geometry.map(({ x }) => x))).toBeLessThanOrEqual(1);

  const cloudHeading = await page.locator(".cloud-provider-settings .settings-group-head > span").boundingBox();
  const refresh = await page.getByRole("button", { name: "Refresh cloud models" }).boundingBox();
  expect(cloudHeading).not.toBeNull();
  expect(refresh).not.toBeNull();
  expect(refresh!.y).toBeGreaterThanOrEqual(cloudHeading!.y + cloudHeading!.height);
  await expectPaneFits(page);
});

test("phone settings keeps the active category underline and footer action visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { settingsWrites } = await openSettings(page);
  const memory = page.getByRole("button", { name: "Memory", exact: true });
  await memory.click();
  await expect(memory).toBeInViewport({ ratio: 1 });
  const underline = await memory.evaluate((button) => {
    const style = getComputedStyle(button);
    return { width: parseFloat(style.borderBottomWidth), style: style.borderBottomStyle, color: style.borderBottomColor };
  });
  expect(underline.width).toBeGreaterThanOrEqual(2);
  expect(underline.style).toBe("solid");
  expect(underline.color).not.toMatch(/transparent|rgba\([^)]*,\s*0\)$/);

  await page.getByRole("button", { name: "General", exact: true }).click();
  await page.getByRole("checkbox", { name: "Use safe computation automatically" }).uncheck();
  const footer = page.locator(".settings-dialog-footer");
  const save = footer.getByRole("button", { name: "Save settings" });
  await expect(save).toBeEnabled();
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(footer.getByRole("button", { name: "Close", exact: true })).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(page.getByRole("status", { name: "Save status" })).toHaveText("All changes saved");
  expect(settingsWrites).toHaveLength(1);
  await expectPaneFits(page);
});

test("switching away from a scrolled category reveals the next heading", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await openSettings(page);
  await page.getByRole("button", { name: "AI Model", exact: true }).click();
  const pane = page.locator(".settings-pane");
  await pane.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => pane.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);

  await page.getByRole("button", { name: "General", exact: true }).click();
  await expect.poll(() => pane.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page.getByRole("heading", { name: "Appearance and responses" })).toBeInViewport({ ratio: 1 });
});

test("the persistent footer saves an unadded memory and navigation protects the next draft", async ({ page }) => {
  const { memoryWrites, settingsWrites } = await openSettings(page, ["Original fact"]);
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  const input = page.getByRole("textbox", { name: "New memory" });
  await input.fill("A typed fact");
  const save = page.locator(".settings-dialog-footer").getByRole("button", { name: "Save changes" });
  await expect(save).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toHaveCount(1);
  await save.click();
  await expect(page.getByRole("status", { name: "Save status" })).toHaveText("All changes saved");
  await expect(input).toHaveValue("");
  await expect(page.getByRole("textbox", { name: "Memory 2" })).toHaveValue("A typed fact");
  expect(memoryWrites).toEqual([{ memos: ["Original fact", "A typed fact"], expected_memos: ["Original fact"] }]);
  expect(settingsWrites).toEqual([]);

  await input.fill("Keep this next draft");
  await page.getByRole("button", { name: "General", exact: true }).click();
  await page.getByRole("button", { name: "Close settings" }).click();
  const prompt = page.getByRole("alertdialog");
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "Keep editing" }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await expect(input).toHaveValue("Keep this next draft");
  expect(new URL(page.url()).pathname).toBe("/settings");
  expect(memoryWrites).toHaveLength(1);
});
