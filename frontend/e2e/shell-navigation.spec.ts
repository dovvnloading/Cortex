import { expect, test, waitForNewChatComposer, type Page } from "./fixtures";

async function stubWorkspace(page: Page) {
  await page.route("**/api/v1/session/exchange", (route) => route.fulfill({
    json: { session_token: "session-navigation", expires_at: "2099-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/system", (route) => route.fulfill({
    json: { api_version: "v1", status: "ok", preview: true, session_required: true, started_at: "2026-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/chats", (route) => route.fulfill({
    json: [{ id: "release", title: "Release planning", timestamp: "2026-01-01T00:00:00Z" }],
  }));
  await page.route("**/api/v1/settings", (route) => route.fulfill({ json: {
    source: "defaults",
    settings: {
      appearance: { theme: "dark" },
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1 },
      memory: { enabled: true },
      translation: { enabled: false },
    },
  } }));
  await page.route("**/api/v1/memories", (route) => route.fulfill({ json: { memos: [] } }));
  await page.route("**/api/v1/models", (route) => route.fulfill({ json: {
    required_models: [], optional_models: [], installed_models: ["local-chat:7b"],
    missing_models: [], optional_missing_models: [], models: [{ name: "local-chat:7b" }],
    connection: { success: true, status: "connected", message: "Connected to local runtime." },
  } }));
}

test("compact navigation contains keyboard focus and restores it after Escape or backdrop dismissal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await stubWorkspace(page);
  await page.goto("/chat/new#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const toggle = page.getByRole("button", { name: "Show chat history" });
  await toggle.focus();
  await toggle.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Chat history" });
  await expect(drawer.getByRole("button", { name: "New thread" })).toBeFocused();

  // More than a full traversal catches escape from either end of the drawer.
  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press("Tab");
    await expect.poll(() => drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  const close = drawer.getByRole("button", { name: "Close chat history" });
  await close.focus();
  await page.keyboard.press("Shift+Tab");
  // Base UI's focus guard transfers focus on the next animation frame. Assert
  // the destination, rather than sampling the guard during that transfer.
  await expect(drawer.getByRole("link", { name: "Agent mode" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(toggle).toBeFocused();

  await toggle.press("Enter");
  await expect(drawer).toBeVisible();
  await page.mouse.click(382, 360);
  await expect(drawer).not.toBeVisible();
  await expect(toggle).toBeFocused();
});

test("Escape closes a Move menu before closing the compact drawer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await stubWorkspace(page);
  await page.route("**/api/v1/chat-groups", (route) => route.fulfill({ json: [{
    id: "research", name: "Research", collapsed: false, position: 0,
    timestamp: "2026-01-01T00:00:00Z",
  }] }));
  await page.goto("/chat/new#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  await page.getByRole("button", { name: "Show chat history" }).click();
  const drawer = page.getByRole("dialog", { name: "Chat history" });
  const move = drawer.getByRole("button", { name: "Move Release planning to a group" });
  await move.focus();
  await move.press("Enter");
  await expect(drawer.getByRole("menu")).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(page.getByRole("menu")).not.toBeVisible();
  await expect(drawer).toBeVisible();
  await expect(move).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Show chat history" })).toBeFocused();
});

test("nested rename and delete return to their own actions before the drawer closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await stubWorkspace(page);
  await page.goto("/chat/new#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  await page.getByRole("button", { name: "Show chat history" }).click();
  const drawer = page.getByRole("dialog", { name: "Chat history" });
  const rename = drawer.getByRole("button", { name: "Rename Release planning" });
  await rename.focus();
  await rename.press("Enter");
  const editor = page.getByRole("dialog", { name: "Rename chat" });
  await expect(editor).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor).not.toBeVisible();
  await expect(drawer).toBeVisible();
  await expect(rename).toBeFocused();

  const remove = drawer.getByRole("button", { name: "Delete Release planning" });
  await remove.focus();
  await remove.press("Enter");
  await page.getByRole("button", { name: "Keep chat" }).click();
  await expect(page.getByRole("alertdialog")).not.toBeVisible();
  await expect(remove).toBeFocused();
  await expect(drawer).toBeVisible();
});

test("the actual unsaved settings guard keeps the drawer until navigation is confirmed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await stubWorkspace(page);
  await page.goto("/settings#bootstrap=launcher-token");
  await expect(page.getByRole("heading", { name: "Settings", level: 2 })).toBeVisible();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: "Show chat history" }).click();
  const drawer = page.getByRole("dialog", { name: "Chat history" });
  await drawer.getByRole("button", { name: "New thread" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);

  await drawer.getByRole("button", { name: "New thread" }).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/new$/);
  await expect(drawer).not.toBeVisible();
  await expect(page.getByLabel("Message Cortex")).toBeVisible();
});

test("collapsing the library on resize preserves focus in the current settings field", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubWorkspace(page);
  await page.goto("/settings?section=model#bootstrap=launcher-token");
  const instructions = page.getByRole("textbox", { name: "System instructions", exact: true });
  await instructions.focus();
  await expect(instructions).toBeFocused();

  await page.setViewportSize({ width: 390, height: 720 });

  // The transition can finish after the person has already continued editing.
  // Its focus restoration must not pull focus away from the current page.
  await expect(page.locator("#thread-archive")).toHaveAttribute("hidden", "");
  await expect(instructions).toBeFocused();
});

test("desktop navigation preserves normal layout and Tab order, and group drafts survive resize", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubWorkspace(page);
  await page.goto("/chat/new#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const library = page.getByRole("complementary", { name: "Chat history" });
  const main = page.getByRole("main");
  const libraryBox = await library.boundingBox();
  const mainBox = await main.boundingBox();
  expect(libraryBox).not.toBeNull();
  expect(mainBox!.x).toBeCloseTo(libraryBox!.x + libraryBox!.width, 0);
  await library.getByRole("link", { name: "Agent mode" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Message Cortex")).toBeFocused();

  await library.getByRole("button", { name: "New group" }).click();
  const field = page.getByRole("textbox", { name: "Group name" });
  await field.fill("Quarterly research");
  await page.setViewportSize({ width: 390, height: 720 });
  await expect(field).toHaveValue("Quarterly research");
  await expect(field).toBeFocused();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Chat history" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New group" })).toBeFocused();
});
