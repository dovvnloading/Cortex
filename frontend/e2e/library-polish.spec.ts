import type { Locator } from "@playwright/test";
import { expect, test, waitForNewChatComposer, type Page } from "./fixtures";

const THREAD_TITLE = "Investigating memory pressure during multi-gigabyte CSV imports on Windows";
const GROUP_NAME = "Engineering research and implementation notes";
const TIMESTAMP = "2026-06-12T12:00:00Z";

// Compare resting layout across disclosure, independently of drawer motion.
test.use({ reducedMotion: "reduce" });

async function openLibrary(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  const chats = [
    { id: "long-thread", title: THREAD_TITLE, timestamp: TIMESTAMP, group_id: "engineering" },
    { id: "loose-thread", title: "Planning a reliable data import with clear recovery steps", timestamp: TIMESTAMP, group_id: null },
  ];
  const groups = [
    { id: "engineering", name: GROUP_NAME, position: 0, collapsed: false, timestamp: TIMESTAMP },
    { id: "reference", name: "Reference", position: 1, collapsed: false, timestamp: TIMESTAMP },
  ];
  const moves: Array<string | null> = [];
  await page.route("**/api/v1/session/exchange", (route) => route.fulfill({
    json: { session_token: "session-library-polish", expires_at: "2099-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/system", (route) => route.fulfill({
    json: { api_version: "v1", status: "ok", preview: true, session_required: true, started_at: TIMESTAMP },
  }));
  await page.route("**/api/v1/chats", (route) => route.fulfill({ json: chats }));
  await page.route("**/api/v1/chat-groups", (route) => route.fulfill({ json: groups }));
  await page.route("**/api/v1/settings", (route) => route.fulfill({
    json: { source: "defaults", settings: {
      appearance: { theme: "dark" }, models: { chat: "local-chat:7b", title: null },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1 },
      memory: { enabled: true }, translation: { enabled: false },
    } },
  }));
  await page.route("**/api/v1/memories", (route) => route.fulfill({ json: { memos: [] } }));
  await page.route("**/api/v1/models", (route) => route.fulfill({ json: {
    required_models: [], optional_models: [], installed_models: ["local-chat:7b"],
    missing_models: [], optional_missing_models: [], models: [{ name: "local-chat:7b" }],
    connection: { success: true, status: "connected", message: "Connected to local runtime." },
  } }));
  await page.route("**/api/v1/chats/long-thread/group", async (route) => {
    const { group_id: destination } = route.request().postDataJSON() as { group_id: string | null };
    moves.push(destination);
    chats[0].group_id = destination;
    await route.fulfill({ json: chats[0] });
  });
  await page.route("**/api/v1/chats/long-thread", async (route) => {
    if (route.request().method() === "PATCH") {
      chats[0].title = (route.request().postDataJSON() as { title: string }).title;
    }
    await route.fulfill({ json: { ...chats[0], revision: 1, messages: [] } });
  });
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  if (width <= 760) await page.getByRole("button", { name: "Show chat history" }).click();
  await expect(page.getByRole("button", { name: THREAD_TITLE, exact: true })).toBeVisible();
  return { moves, chats };
}

async function rowLayout(row: Locator) {
  return row.evaluate((element) => {
    const bounds = (selector: string) => {
      const node = element.querySelector(selector)!;
      const { x, y, width, height, right, bottom } = node.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    };
    return { select: bounds(".chat-row-select"), title: bounds(".chat-row-title"), date: bounds(".chat-row-date"), actions: bounds(".chat-row-actions") };
  });
}

for (const width of [390, 1280]) {
  test(`keeps long thread titles and dates clear of their actions at ${width}px`, async ({ page }) => {
    await openLibrary(page, width);
    const select = page.getByRole("button", { name: THREAD_TITLE, exact: true });
    const row = page.locator(".chat-row").filter({ has: select });
    const title = row.locator(".chat-row-title");
    const initial = await rowLayout(row);
    const titleBefore = await title.boundingBox();

    await expect(row.locator(".chat-row-date")).toBeVisible();
    expect(initial.title.bottom).toBeLessThanOrEqual(initial.date.y);
    expect(initial.title.bottom).toBeLessThanOrEqual(initial.actions.y);
    expect(initial.select.height).toBeGreaterThanOrEqual(44);
    expect(initial.select.bottom).toBeGreaterThanOrEqual(initial.actions.bottom);
    expect(initial.select.right).toBeGreaterThanOrEqual(initial.actions.right - 1);
    expect(initial.date.right).toBeLessThan(initial.actions.x);
    await expect(select).toHaveAccessibleDescription(await row.locator(".chat-row-date").innerText());

    await select.hover();
    expect(await title.boundingBox()).toEqual(titleBefore);
    expect(await rowLayout(row)).toEqual(initial);
    const move = row.getByRole("button", { name: `Move ${THREAD_TITLE} to a group` });
    await expect(move).toBeVisible();
    await select.focus();
    await page.keyboard.press("Tab");
    await expect(move).toBeFocused();
    expect(await title.boundingBox()).toEqual(titleBefore);

    await move.press("Enter");
    await expect(page.getByRole("menu", { name: `Move ${THREAD_TITLE} to a group` })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: GROUP_NAME, exact: true })).toBeDisabled();
    await expect(page.getByRole("menuitem", { name: "Reference", exact: true })).toBeFocused();
    expect(await title.boundingBox()).toEqual(titleBefore);
    await page.keyboard.press("Escape");
    await expect(move).toBeFocused();
    await page.keyboard.press("Tab");
    const rename = row.getByRole("button", { name: `Rename ${THREAD_TITLE}` });
    await expect(rename).toBeFocused();
    await rename.press("Enter");
    await expect(page.getByRole("dialog", { name: "Rename chat" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Chat title" })).toHaveValue(THREAD_TITLE);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(rename).toBeFocused();
    expect(await title.boundingBox()).toEqual(titleBefore);

    // The metadata sits over the row's selection button, so its quieter
    // second line remains part of the same generous click target.
    const date = await row.locator(".chat-row-date").boundingBox();
    await page.mouse.click(date!.x + date!.width / 2, date!.y + date!.height / 2);
    await expect(page).toHaveURL(/\/chat\/long-thread$/);
  });
}

test("keeps long group names and counts separate from their action strip", async ({ page }) => {
  await openLibrary(page, 1280);
  const toggle = page.getByRole("button", { name: `Collapse ${GROUP_NAME}`, exact: true });
  const header = page.locator(".chat-group-header").filter({ has: toggle });
  const name = header.locator(".chat-group-name");
  const count = header.locator(".chat-group-count");
  const nameBefore = await name.boundingBox();
  const countBefore = await count.boundingBox();
  await toggle.hover();
  expect(await name.boundingBox()).toEqual(nameBefore);
  expect(await count.boundingBox()).toEqual(countBefore);
  const actions = await header.locator(".chat-group-actions").boundingBox();
  expect(actions).not.toBeNull();
  expect(countBefore!.x + countBefore!.width).toBeLessThanOrEqual(actions!.x);

  await toggle.focus();
  await page.keyboard.press("Tab");
  const rename = page.getByRole("button", { name: `Rename group ${GROUP_NAME}` });
  await expect(rename).toBeFocused();
  await rename.press("Enter");
  await expect(page.getByRole("dialog", { name: "Rename group" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Group name" })).toHaveValue(GROUP_NAME);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await name.boundingBox()).toEqual(nameBefore);
  expect(await count.boundingBox()).toEqual(countBefore);
});

test("moves and renames a thread through the separated action row", async ({ page }) => {
  const { moves, chats } = await openLibrary(page, 1280);
  const move = page.getByRole("button", { name: `Move ${THREAD_TITLE} to a group` });
  await move.focus();
  await move.press("Enter");
  await page.getByRole("menuitem", { name: "Reference", exact: true }).click();
  await expect.poll(() => moves).toEqual(["reference"]);
  const destination = page.locator(".chat-group").filter({
    has: page.getByRole("button", { name: "Collapse Reference", exact: true }),
  });
  await expect(destination.getByRole("button", { name: THREAD_TITLE, exact: true })).toBeVisible();
  const rename = destination.getByRole("button", { name: `Rename ${THREAD_TITLE}` });
  await rename.focus();
  await rename.press("Enter");
  await page.getByRole("textbox", { name: "Chat title" }).fill("CSV import memory notes");
  await page.getByRole("button", { name: "Save title", exact: true }).click();
  await expect(destination.getByRole("button", { name: "CSV import memory notes", exact: true })).toBeVisible();
  expect(chats[0].title).toBe("CSV import memory notes");
  await expect(page.getByRole("button", { name: "Rename CSV import memory notes" })).toBeFocused();
});
