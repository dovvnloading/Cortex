import { expect, test, waitForNewChatComposer, type Page } from "./fixtures";

type WorkspaceOptions = {
  models?: string[];
  selectedModel?: string | null;
  connectionSuccess?: boolean;
  connectionMessage?: string;
};

async function stubWorkspace(page: Page, {
  models = ["local-chat:7b", "local-chat:13b"],
  selectedModel = models[0] ?? null,
  connectionSuccess = true,
  connectionMessage = "Connected to local runtime.",
}: WorkspaceOptions = {}) {
  let settings = {
    appearance: { theme: "dark" },
    models: { chat: selectedModel, title: null, translation: "translategemma:4b" },
    generation: { temperature: 0.7, num_ctx: 4096, seed: -1 },
    memory: { enabled: true },
    translation: { enabled: false },
  };

  await page.route("**/api/v1/session/exchange", async (route) => {
    await route.fulfill({ json: { session_token: "session-composer", expires_at: "2099-01-01T00:00:00Z" } });
  });
  await page.route("**/api/v1/system", async (route) => {
    await route.fulfill({ json: { api_version: "v1", status: "ok", preview: true, session_required: true, started_at: "2026-01-01T00:00:00Z" } });
  });
  await page.route("**/api/v1/chats", async (route) => {
    if (route.request().method() === "GET") await route.fulfill({ json: [] });
    else await route.continue();
  });
  await page.route("**/api/v1/settings", async (route) => {
    if (route.request().method() === "PUT") settings = (await route.request().postDataJSON()).settings;
    await route.fulfill({ json: { source: "sqlite", settings, present_keys: [], invalid_keys: [] } });
  });
  await page.route("**/api/v1/memories", async (route) => {
    await route.fulfill({ json: { memos: [] } });
  });
  await page.route("**/api/v1/models", async (route) => {
    await route.fulfill({
      json: {
        required_models: [], optional_models: [], installed_models: models,
        missing_models: [], optional_missing_models: [],
        models: models.map((name) => ({ name, supports_vision: name.includes("vision") })),
        connection: { success: connectionSuccess, status: connectionSuccess ? "connected" : "error", message: connectionMessage },
      },
    });
  });
}

test("keeps the workspace and composer picker usable when the inventory is taller than the viewport", async ({ page }) => {
  const models = [
    "gemma4:12b",
    "granite4.1:8b",
    "igors/gemma-4-EB4-it-heretic-GGUF:latest",
    "ministral-3:8b",
    "mxbai-embed-large:latest",
    "nemotron-3-nano:4b",
    "nomic-embed-text:latest",
    "qwen3:8b",
    "qwen3.5:9b",
    "rnj-1:latest",
    "translategemma:4b",
  ];

  await page.setViewportSize({ width: 800, height: 500 });
  await stubWorkspace(page, { models, selectedModel: null });
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);

  await expect(page.getByRole("heading", { name: "New thread" })).toBeVisible();
  await expect(page.getByLabel("Message Cortex")).toBeVisible();
  await page.getByRole("button", { name: "Select a local model" }).click();
  await expect(page.getByRole("listbox", { name: "Discovered local models" })).toBeVisible();

  const layout = await page.evaluate(() => {
    const listNode = document.querySelector<HTMLElement>(".model-picker-list");
    return {
      listScrolls: Boolean(listNode && listNode.scrollHeight > listNode.clientHeight),
      listBottom: listNode?.getBoundingClientRect().bottom ?? 0,
      viewportHeight: window.innerHeight,
    };
  });
  expect(layout.listScrolls).toBe(true);
  expect(layout.listBottom).toBeLessThanOrEqual(layout.viewportHeight);

  await page.getByRole("option", { name: /translategemma:4b/i }).click();
  await expect(page.getByRole("button", { name: "Selected local model: translategemma:4b" })).toBeVisible();
});

test("renders chat parameters above the composer surface", async ({ page }) => {
  await stubWorkspace(page);
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);

  await page.getByRole("button", { name: "Generation parameters for this chat" }).click();
  await expect(page.getByRole("dialog", { name: "Generation parameters" })).toBeVisible();

  const layering = await page.evaluate(() => {
    const popover = document.querySelector<HTMLElement>(".params-popover");
    const positioner = popover?.parentElement;
    const composer = document.querySelector<HTMLElement>(".composer-dock");
    if (!popover || !positioner || !composer) return { found: false as const };

    const popoverRect = popover.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();
    const left = Math.max(popoverRect.left, composerRect.left);
    const right = Math.min(popoverRect.right, composerRect.right);
    const top = Math.max(popoverRect.top, composerRect.top);
    const bottom = Math.min(popoverRect.bottom, composerRect.bottom);
    const overlaps = right > left && bottom > top;
    const topElement = overlaps ? document.elementFromPoint((left + right) / 2, (top + bottom) / 2) : null;

    return {
      found: true as const,
      positionerZIndex: Number.parseInt(getComputedStyle(positioner).zIndex, 10),
      composerZIndex: Number.parseInt(getComputedStyle(composer).zIndex, 10),
      overlaps,
      topElementIsPopover: Boolean(topElement?.closest(".params-popover")),
    };
  });

  expect(layering.found).toBe(true);
  if (layering.found) {
    expect(layering.positionerZIndex).toBeGreaterThan(layering.composerZIndex);
    if (layering.overlaps) expect(layering.topElementIsPopover).toBe(true);
  }
});

test("keeps a multiline draft when generation acceptance fails", async ({ page }) => {
  let generationRequests = 0;
  let submittedInput = "";
  await stubWorkspace(page);
  await page.route("**/api/v1/generations", async (route) => {
    generationRequests += 1;
    submittedInput = (await route.request().postDataJSON()).user_input;
    await route.fulfill({ status: 503, json: { detail: "Local runtime is unavailable." } });
  });

  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const composer = page.getByLabel("Message Cortex");
  await expect(composer).toBeVisible();

  await composer.fill("First line");
  await composer.press("Shift+Enter");
  await composer.type("Second line");
  await composer.press("Enter");

  await expect.poll(() => generationRequests).toBe(1);
  expect(submittedInput).toBe("First line\nSecond line");
  await expect(page.getByRole("alert")).toContainText("Local runtime is unavailable.");
  await expect(composer).toHaveValue("First line\nSecond line");
  await expect(composer).toBeFocused();
});

test("selects and persists a model from the composer picker", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubWorkspace(page);
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);

  const trigger = page.getByRole("button", { name: "Selected local model: local-chat:7b" });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const option = page.getByRole("option", { name: "local-chat:13b" });
  await expect(option).toBeVisible();
  const overflow = await page.evaluate(() => ({
    toolbar: getComputedStyle(document.querySelector(".composer-toolbar-leading")!).overflow,
    modelControl: getComputedStyle(document.querySelector(".composer-model-control")!).overflow,
  }));
  expect(overflow).toEqual({ toolbar: "visible", modelControl: "visible" });

  await option.click();
  await expect(page.getByRole("button", { name: "Selected local model: local-chat:13b" })).toBeVisible();
  await expect(page.getByText("local-chat:13b is ready for local chat.")).toBeVisible();
  await page.getByLabel("Message Cortex").fill("Continue with the selected model.");
  // A confirmation must leave the composer actionable while it is visible.
  await page.getByRole("button", { name: "Send message" }).click({ trial: true, timeout: 1500 });
});

test("keeps composer model options inside a compact viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubWorkspace(page);
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);

  const trigger = page.getByRole("button", { name: "Selected local model: local-chat:7b" });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const option = page.getByRole("option", { name: "local-chat:13b" });
  await expect(option).toBeVisible();
  const optionBox = await option.boundingBox();
  expect(optionBox).not.toBeNull();
  expect(optionBox!.x).toBeGreaterThanOrEqual(0);
  expect(optionBox!.x + optionBox!.width).toBeLessThanOrEqual(390);

  await option.click();
  await expect(page.getByRole("button", { name: "Selected local model: local-chat:13b" })).toBeVisible();
});

test("keeps a next draft available while a response is stopped", async ({ page }) => {
  const threadId = "thread-composer";
  const jobId = "job-composer";
  let generationRequests = 0;
  let cancelRequests = 0;
  let releaseEvents!: () => void;
  const eventsReady = new Promise<void>((resolve) => { releaseEvents = resolve; });

  await stubWorkspace(page);
  await page.route(`**/api/v1/chats/${threadId}`, async (route) => {
    await route.fulfill({ json: { id: threadId, title: "Composer", timestamp: "2026-01-01T00:00:00Z", revision: 1, messages: [{ id: "m-1", role: "user", content: "Start a response" }] } });
  });
  await page.route("**/api/v1/generations", async (route) => {
    generationRequests += 1;
    await route.fulfill({ status: 202, json: { job_id: jobId, kind: "generation", status: "queued", thread_id: threadId, user_message_id: "m-1" } });
  });
  await page.route(`**/api/v1/generations/${jobId}/cancel`, async (route) => {
    cancelRequests += 1;
    await route.fulfill({ json: { job_id: jobId, kind: "generation", status: "cancelling", thread_id: threadId, sequence: 2 } });
  });
  await page.route(`**/api/v1/generations/${jobId}/events`, async (route) => {
    await eventsReady;
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: [
        `id: 1\nevent: generation.queued\ndata: {"event_id":1,"event":"generation.queued","job_id":"${jobId}","thread_id":"${threadId}","data":{"message":"Queued"}}\n\n`,
        `id: 2\nevent: generation.cancelled\ndata: {"event_id":2,"event":"generation.cancelled","job_id":"${jobId}","thread_id":"${threadId}","data":{"message":"Response stopped."}}\n\n`,
      ].join(""),
    });
  });

  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const composer = page.getByLabel("Message Cortex");
  await composer.fill("Start a response");
  await composer.press("Enter");
  await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible();

  await composer.fill("Prepared after this response");
  await composer.press("Enter");
  await expect(composer).toHaveValue("Prepared after this response\n");
  expect(generationRequests).toBe(1);

  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect.poll(() => cancelRequests).toBe(1);
  releaseEvents();

  await expect(page.getByRole("alert")).toContainText("Response stopped.");
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled();
  await expect(composer).toHaveValue("Prepared after this response\n");
});

test.describe("compact window", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("opens a toolbar popover with one click even though focus reveals the keyboard hint", async ({ page }) => {
    // Pressing a toolbar control focuses the composer, which is what shows
    // the "Enter to send" hint. At this width the hint used to take a row of
    // its own on mousedown and lift the toolbar before mouseup, so the click
    // landed on empty space and nothing opened.
    await stubWorkspace(page, { models: ["local-chat:7b"] });
    await page.goto("/#bootstrap=launcher-token");
    await waitForNewChatComposer(page);

    const trigger = page.getByRole("button", { name: "Generation parameters for this chat" });
    const before = await trigger.boundingBox();
    await trigger.click();

    await expect(page.getByRole("dialog", { name: "Generation parameters" })).toBeVisible();
    const after = await trigger.boundingBox();
    expect(after?.y).toBe(before?.y);
  });

  test("keeps the composer usable without horizontal overflow", async ({ page }) => {
    await stubWorkspace(page, { models: ["local-chat:7b"] });
    await page.goto("/#bootstrap=launcher-token");
    await waitForNewChatComposer(page);
    await expect(page.getByRole("button", { name: "Show chat history" })).toBeVisible();

    const composer = page.getByLabel("Message Cortex");
    await expect(composer).toBeVisible();
    await composer.fill(Array.from({ length: 10 }, (_, index) => `Line ${index + 1}`).join("\n"));

    await expect(page.getByRole("button", { name: "Send message" })).toBeVisible();
    const layout = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      composerHeight: (document.querySelector("#chat-composer") as HTMLTextAreaElement).clientHeight,
      composerScrollHeight: (document.querySelector("#chat-composer") as HTMLTextAreaElement).scrollHeight,
    }));
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.composerHeight).toBeLessThan(layout.composerScrollHeight);
  });
});

for (const width of [800, 900]) {
  test(`keeps the Parameters control still while it receives focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await stubWorkspace(page, { models: ["local-chat:7b"] });
    await page.goto("/#bootstrap=launcher-token");
    await waitForNewChatComposer(page);

    const trigger = page.getByRole("button", { name: "Generation parameters for this chat" });
    const before = await trigger.boundingBox();
    expect(before).not.toBeNull();
    await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
    await page.mouse.down();
    await expect(trigger).toBeFocused();
    const during = await trigger.boundingBox();
    expect(during).toEqual(before);
    await page.mouse.up();

    await expect(page.getByRole("dialog", { name: "Generation parameters" })).toBeVisible();
  });
}

for (const width of [390, 900, 1280]) {
  test(`shows the complete runtime recovery instruction without crowding Send at ${width}px`, async ({ page }) => {
    const message = "Could not connect to Ollama. Please start Ollama and retry this local runtime connection.";
    await page.setViewportSize({ width, height: 700 });
    await stubWorkspace(page, {
      models: ["local-chat:7b"],
      connectionSuccess: false,
      connectionMessage: message,
    });
    await page.goto("/#bootstrap=launcher-token");
    await waitForNewChatComposer(page);

    const status = page.locator(".composer-status");
    const send = page.getByRole("button", { name: "Send message" });
    await expect(status).toHaveText(message);
    await expect(status).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Message Cortex" })).toHaveAccessibleDescription(message);
    const statusBox = await status.boundingBox();
    const sendBox = await send.boundingBox();
    expect(statusBox).not.toBeNull();
    expect(sendBox).not.toBeNull();
    expect(statusBox!.y).toBeGreaterThanOrEqual(sendBox!.y + sendBox!.height);
    const layout = await status.evaluate((element) => ({
      scrollWidth: element.scrollWidth, width: element.clientWidth,
      scrollHeight: element.scrollHeight, height: element.clientHeight,
      documentWidth: document.documentElement.scrollWidth, viewportWidth: window.innerWidth,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.height);
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
  });
}

test("stages a document as a composer chip and sends only its opaque metadata", async ({ page }) => {
  let stagedRequests = 0;
  let generationPayload: Record<string, unknown> | null = null;
  await stubWorkspace(page);
  await page.route("**/api/v1/attachments", async (route) => {
    stagedRequests += 1;
    await route.fulfill({
      status: 201,
      json: {
        attachment_id: "attachment-doc-1",
        filename: "notes.md",
        mime_type: "text/markdown",
        size: 15,
        sha256: "a".repeat(64),
        kind: "document",
        expires_at: "2099-01-01T00:00:00Z",
      },
    });
  });
  await page.route("**/api/v1/generations", async (route) => {
    generationPayload = await route.request().postDataJSON();
    await route.fulfill({ status: 503, json: { detail: "Local runtime is unavailable." } });
  });

  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  await page.getByLabel("Attach images or documents").setInputFiles({
    name: "notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("private document"),
  });

  await expect.poll(() => stagedRequests).toBe(1);
  await expect(page.getByText("notes.md")).toBeVisible();
  await expect(page.getByLabel("Message Cortex")).toHaveValue("");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect.poll(() => generationPayload).not.toBeNull();
  expect(generationPayload).toMatchObject({
    user_input: "Please review the attached file(s).",
    attachments: [{ attachment_id: "attachment-doc-1", filename: "notes.md", kind: "document" }],
  });
  expect(JSON.stringify(generationPayload)).not.toContain("private document");
});

test("explains when the selected model cannot accept an image attachment", async ({ page }) => {
  await stubWorkspace(page, { models: ["local-chat:7b"] });
  await page.route("**/api/v1/attachments", async (route) => {
    await route.fulfill({
      status: 201,
      json: {
        attachment_id: "attachment-image-1",
        filename: "photo.png",
        mime_type: "image/png",
        size: 8,
        sha256: "b".repeat(64),
        kind: "image",
        expires_at: "2099-01-01T00:00:00Z",
      },
    });
  });

  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  await page.getByLabel("Attach images or documents").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from([137, 80, 78, 71]),
  });

  await expect(page.getByRole("alert")).toContainText("cannot accept images");
  await expect(page.getByRole("button", { name: "Send message" })).toBeDisabled();
});

const labModelId = "org/shared:stable";
const longModelId = `tenant/${"deployment-".repeat(13)}v2:0`;
const labCatalog = Array.from({ length: 600 }, (_, i) => `org/chat-${i.toString().padStart(3, "0")}`);

async function stubCloudCatalogs(page: Page) {
  const catalogs = new Map([
    ["lab-a", [labModelId, ...labCatalog]],
    ["lab-b", [labModelId, longModelId]],
  ]);
  await page.route("**/api/v1/cloud/providers", (route) => route.fulfill({
    json: { providers: Array.from(catalogs.keys(), (id) => ({ id, label: id, configured: true, setup: "Test account" })) },
  }));
  await page.route("**/api/v1/cloud/providers/*/models", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2)!;
    return route.fulfill({ json: { models: (catalogs.get(id) ?? []).map((model) => `cloud:${id}:${model}`) } });
  });
  return catalogs;
}

test("selects the exact cloud deployment by keyboard in a compact window with duplicate model names", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await stubWorkspace(page, { models: [], selectedModel: `cloud:lab-a:${labModelId}`, connectionSuccess: false });
  await stubCloudCatalogs(page);
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const trigger = page.getByRole("button", { name: `Selected cloud model: lab-a / ${labModelId}` });
  await expect(page.getByText("Sending to lab-a", { exact: false })).toBeVisible();
  await trigger.focus();
  await trigger.press("ArrowDown");
  const search = page.getByRole("combobox", { name: /search.*models/i });
  await expect(search).toBeFocused();
  await search.fill(labModelId);
  await expect(page.getByRole("option")).toHaveCount(2);
  await expect(page.getByRole("option", { name: `lab-a / ${labModelId}` })).toHaveAttribute("aria-selected", "true");
  await search.fill("deployment-");
  const option = page.getByRole("option", { name: `lab-b / ${longModelId}` });
  await expect(option).toBeVisible();
  const bounds = await page.getByRole("listbox").boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
  const persisted = page.waitForRequest((request) => request.method() === "PUT" && request.url().endsWith("/settings"));
  await search.press("Enter");
  expect((await persisted).postDataJSON().settings.models.chat).toBe(`cloud:lab-b:${longModelId}`);
  await expect(page.getByRole("button", { name: `Selected cloud model: lab-b / ${longModelId}` })).toBeFocused();
  await expect(page.getByText("Sending to lab-b", { exact: false })).toBeVisible();
  await expect(page.getByText("Cloud model selected for lab-b.")).toBeVisible();
  await page.getByLabel("Message Cortex").fill("Can I send immediately?");
  // Checks hit testing while the selection confirmation is still displayed.
  await page.getByRole("button", { name: "Send message" }).click({ trial: true, timeout: 1500 });
  for (const element of [page.getByRole("button", { name: "Send message" }), page.getByLabel("Message Cortex"),
    page.getByLabel("Keyboard shortcuts", { exact: true }).getByText("lists every shortcut", { exact: false })]) {
    const rect = await element.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(375);
  }
});

test("preserves a draft and shows the new destination after another window changes the chat model", async ({ page }) => {
  const previous = `cloud:lab-a:${labModelId}`;
  const changed = `cloud:lab-b:${labModelId}`;
  await stubWorkspace(page, { selectedModel: previous });
  await stubCloudCatalogs(page);
  await page.goto("/#bootstrap=launcher-token");
  await waitForNewChatComposer(page);
  const draft = page.getByLabel("Message Cortex");
  await draft.fill("Keep this draft in the first window.");
  const send = page.getByRole("button", { name: "Send message" });
  await expect(send).toBeEnabled();
  // A second window saved the other provider while this draft was open.
  await page.route("**/api/v1/settings", (route) => route.fulfill({ json: {
    source: "sqlite", present_keys: [], invalid_keys: [],
    settings: { models: { chat: changed }, generation: {}, translation: { enabled: false }, memory: { enabled: true }, appearance: { theme: "dark" } },
  } }));
  let sends = 0;
  await page.route("**/api/v1/generations", async (route) => {
    sends++;
    expect(route.request().postDataJSON().expected_model).toBe(previous);
    await route.fulfill({ status: 409, json: { detail: {
      code: "chat_model_changed", message: "The chat model changed. Check the selected model before sending again.",
    } } });
  });
  await draft.press("Enter");
  await expect(page.getByRole("alert")).toContainText("The chat model changed");
  await expect(page.getByRole("button", { name: `Selected cloud model: lab-b / ${labModelId}` })).toBeVisible();
  await expect(draft).toHaveValue("Keep this draft in the first window.");
  await expect(page.getByRole("button", { name: "Retry last message" })).toHaveCount(0);
  expect(sends).toBe(1);
});

test("shows a failed provider refresh in Settings, keeps its last catalog, then removes a retired model", async ({ page }) => {
  const selected = `cloud:lab-b:${labModelId}`;
  await stubWorkspace(page, { models: [], selectedModel: selected, connectionSuccess: false });
  const catalogs = await stubCloudCatalogs(page);
  await page.goto("/settings?section=model#bootstrap=launcher-token");
  const provider = page.getByRole("combobox", { name: "Cloud provider" });
  await expect(provider).toContainText("lab-b");
  await expect(page.getByText("2 chat models available")).toBeVisible();
  const endpoint = "**/api/v1/cloud/providers/lab-b/models";
  await page.route(endpoint, (route) => route.fulfill({ status: 502, json: { detail: "Provider temporarily unavailable." } }));
  const refresh = page.getByRole("button", { name: "Refresh cloud models" });
  await page.setViewportSize({ width: 375, height: 667 });
  expect(await refresh.evaluate((element) => {
    const label = document.createRange();
    label.selectNodeContents(element);
    return label.getClientRects().length;
  })).toBe(1);
  await refresh.click();
  await expect(page.getByText("Provider temporarily unavailable.", { exact: true })).toBeVisible();
  await expect(page.getByText("Last successful check found 2 chat models.")).toBeVisible();
  await page.getByRole("button", { name: "Chat model", exact: true }).click();
  const search = page.getByRole("combobox", { name: /search.*models/i });
  await search.fill(labModelId);
  await expect(page.getByRole("option", { name: `lab-b / ${labModelId}` })).toHaveAttribute("aria-selected", "true");
  await search.press("Escape");
  await page.unroute(endpoint);
  catalogs.set("lab-b", [longModelId]);
  await refresh.click();
  await expect(page.getByText("1 chat model available", { exact: true })).toBeVisible();
  await expect(page.getByText("Provider temporarily unavailable.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.getByRole("button", { name: `Selected cloud model: lab-b / ${labModelId}` })).toBeVisible();
  await page.getByLabel("Message Cortex").fill("Keep this draft until I choose a model.");
  await expect(page.getByRole("button", { name: "Send message" })).toBeDisabled();
});
