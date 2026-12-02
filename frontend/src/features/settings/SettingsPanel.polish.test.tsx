import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CortexSettings, ModelResponse } from "../../../../contracts/cortex-api";
import { navigate } from "../../lib/navigation";
import { SettingsPanel } from "./SettingsPanel";

const initialSettings: CortexSettings = {
  revision: 1,
  appearance: { theme: "dark" },
  models: { chat: "local-chat:7b", title: null },
};
const models: ModelResponse = {
  required_models: [],
  optional_models: [],
  installed_models: ["local-chat:7b"],
  models: [{ name: "local-chat:7b" }],
  connection: { success: true, status: "connected", message: "Ready" },
};

function renderSettings(initialMemos: string[] = ["Original fact"]) {
  const onReplaceMemory = vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue(undefined);
  const onSave = vi.fn<(settings: CortexSettings) => Promise<CortexSettings | null>>()
    .mockImplementation(async (next) => ({ ...next, revision: (next.revision ?? 0) + 1 }));
  function Host() {
    const [settings, setSettings] = useState(initialSettings);
    const [memos, setMemos] = useState(initialMemos);
    return (
      <SettingsPanel
        settings={settings}
        memos={memos}
        saving={false}
        memoryBusy={false}
        onSave={async (next) => {
          const saved = await onSave(next);
          if (saved) setSettings(saved);
          return saved;
        }}
        onAddMemory={async (memo) => { setMemos((current) => [...current, memo]); }}
        onReplaceMemory={async (next) => {
          await onReplaceMemory(next);
          setMemos(next.map((value) => value.trim()).filter(Boolean));
        }}
        onClearMemory={async () => { setMemos([]); }}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn().mockResolvedValue(undefined)}
        onPullModel={vi.fn().mockResolvedValue(undefined)}
        llamacppStatus={{ state: "idle", binary_present: false, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={() => navigate("/chat/new")}
      />
    );
  }
  return { ...render(<Host />), onReplaceMemory, onSave };
}

beforeEach(() => { window.history.replaceState({}, "", "/settings"); });
afterEach(() => { window.history.replaceState({}, "", "/chat/new"); });

describe("Settings save and category polish", () => {
  it("offers one persistent Save action for memory-only edits without writing unchanged settings", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings();
    await user.click(screen.getByRole("button", { name: "Memory" }));
    const input = screen.getByRole("textbox", { name: "Memory 1" });
    await user.clear(input);
    await user.type(input, "Updated fact");

    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save.closest("footer")).not.toBeNull();
    expect(save).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Memory changes ready to save");
    await user.click(save);

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All changes saved"));
    expect(onReplaceMemory).toHaveBeenCalledExactlyOnceWith(["Updated fact"]);
    expect(onSave).not.toHaveBeenCalled();
    expect(input).toHaveValue("Updated fact");
    expect(save).toBeDisabled();
  });

  it("guards a typed new memory across categories, reload, and navigation, then saves it on exit", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings([]);
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "Prefers concise answers");
    await user.click(screen.getByRole("button", { name: "General" }));
    const reload = new Event("beforeunload", { cancelable: true });
    act(() => { window.dispatchEvent(reload); });
    expect(reload.defaultPrevented).toBe(true);

    await user.click(screen.getByRole("button", { name: "Close settings" }));
    let prompt = await screen.findByRole("alertdialog");
    await user.click(within(prompt).getByRole("button", { name: "Keep editing" }));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("Prefers concise answers");

    await user.click(screen.getByRole("button", { name: "Close settings" }));
    prompt = await screen.findByRole("alertdialog");
    await user.click(within(prompt).getByRole("button", { name: "Save and close" }));
    await waitFor(() => expect(window.location.pathname).toBe("/chat/new"));
    expect(onReplaceMemory).toHaveBeenCalledExactlyOnceWith(["Prefers concise answers"]);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("keeps both edits and an unadded fact after a failed save and saves them together on retry", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings();
    onReplaceMemory.mockRejectedValueOnce(new Error("409 stale memories"));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "Memory 1" }), " revised");
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "A new fact");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(screen.getByRole("textbox", { name: "Memory 1" })).toHaveValue("Original fact revised");
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("A new fact");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All changes saved"));
    expect(onReplaceMemory).toHaveBeenLastCalledWith(["Original fact revised", "A new fact"]);
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Memory 2" })).toHaveValue("A new fact");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("settles a removal replaced by the same new fact even when the saved list is unchanged", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory } = renderSettings(["Original fact"]);
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.click(screen.getByRole("button", { name: "Remove memory 1" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "Original fact");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("status", { name: "Save status" })).toHaveTextContent("All changes saved"));
    expect(screen.getByRole("textbox", { name: "Memory 1" })).toHaveValue("Original fact");
    expect(screen.queryByRole("textbox", { name: "Memory 1 (removed)" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(onReplaceMemory).toHaveBeenCalledExactlyOnceWith(["Original fact"]);
  });

  it("does not map a saved old value back onto the edited row that used to own it", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory } = renderSettings(["A"]);
    await user.click(screen.getByRole("button", { name: "Memory" }));
    const first = screen.getByRole("textbox", { name: "Memory 1" });
    await user.clear(first);
    await user.type(first, "B");
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "A");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("status", { name: "Save status" })).toHaveTextContent("All changes saved"));
    expect(screen.getByRole("textbox", { name: "Memory 1" })).toHaveValue("B");
    expect(screen.getByRole("textbox", { name: "Memory 2" })).toHaveValue("A");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(onReplaceMemory).toHaveBeenCalledExactlyOnceWith(["B", "A"]);
  });

  it("preserves newer text typed in the add field while the previous draft saves", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory } = renderSettings([]);
    let finish!: () => void;
    onReplaceMemory.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    const input = screen.getByRole("textbox", { name: "New memory" });
    await user.type(input, "First fact");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    await user.clear(input);
    await user.type(input, "Second fact, still being written");
    await act(async () => { finish(); });

    expect(input).toHaveValue("Second fact, still being written");
    expect(screen.getByRole("textbox", { name: "Memory 1" })).toHaveValue("First fact");
    expect(screen.getByRole("status")).toHaveTextContent("Memory changes ready to save");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All changes saved"));
    expect(onReplaceMemory).toHaveBeenLastCalledWith(["First fact", "Second fact, still being written"]);
  });

  it("saves memory before settings and keeps settings pending when memory save fails", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings();
    onReplaceMemory.mockRejectedValueOnce(new Error("409 stale memories"));
    await user.click(screen.getByRole("combobox", { name: "Theme" }));
    await user.click(await screen.findByRole("option", { name: "Light" }));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "New fact");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
    expect(onSave).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All changes saved"));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ appearance: { theme: "light" } }));
    expect(onReplaceMemory.mock.invocationCallOrder.at(-1)).toBeLessThan(onSave.mock.invocationCallOrder[0]);
  });

  it("keeps a newer settings edit unsaved when it is made during a memory-only save", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings([]);
    let finish!: () => void;
    onReplaceMemory.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "A saved fact");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await user.click(screen.getByRole("button", { name: "General" }));
    await user.click(screen.getByRole("combobox", { name: "Theme" }));
    await user.click(await screen.findByRole("option", { name: "Light" }));
    await act(async () => { finish(); });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveTextContent("Light");
    expect(screen.getByRole("status", { name: "Save status" })).toHaveTextContent("Changes ready to save");
    expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled();
  });

  it("does not repeat a successful memory write when settings fail after it", async () => {
    const user = userEvent.setup();
    const { onReplaceMemory, onSave } = renderSettings([]);
    onSave.mockResolvedValueOnce(null);
    await user.click(screen.getByRole("combobox", { name: "Theme" }));
    await user.click(await screen.findByRole("option", { name: "Light" }));
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "Saved even if settings fail");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("status", { name: "Save status" })).toHaveTextContent("Changes ready to save"));
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Memory 1" })).toHaveValue("Saved even if settings fail");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("status", { name: "Save status" })).toHaveTextContent("All changes saved"));
    expect(onReplaceMemory).toHaveBeenCalledOnce();
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("opens each category at its heading without discarding memory drafts", async () => {
    const user = userEvent.setup();
    renderSettings();
    await user.click(screen.getByRole("button", { name: "Memory" }));
    await user.type(screen.getByRole("textbox", { name: "New memory" }), "Draft fact");
    const pane = screen.getByRole("region", { name: "Memory" });
    pane.scrollTop = 420;

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    expect(screen.getByRole("region", { name: "AI Model" }).scrollTop).toBe(0);
    expect(screen.getByRole("button", { name: "AI Model" })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("button", { name: "Memory" }));
    expect(screen.getByRole("textbox", { name: "New memory" })).toHaveValue("Draft fact");
  });
});
