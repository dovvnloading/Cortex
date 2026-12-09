import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CortexSettings, ModelResponse } from "../../../../contracts/cortex-api";
import { SettingsPanel } from "./SettingsPanel";

describe("SettingsPanel", () => {
  it("merges external settings changes before saving a mounted draft", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const initialSettings: CortexSettings = {
      revision: 2,
      appearance: { theme: "dark" },
      models: { chat: null, title: null },
    };
    const latestSettings: CortexSettings = {
      revision: 3,
      appearance: { theme: "light" },
      models: { chat: "gguf:demo.Q4_K_M.gguf", title: null },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["gguf:demo.Q4_K_M.gguf"],
      models: [{ name: "gguf:demo.Q4_K_M.gguf" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    const props = {
      memos: [],
      saving: false,
      memoryBusy: false,
      onSave,
      onAddMemory: vi.fn<(memo: string) => Promise<void>>().mockResolvedValue(),
      onReplaceMemory: vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue(),
      onClearMemory: vi.fn<() => Promise<void>>().mockResolvedValue(),
      models,
      modelBusy: false,
      modelProgress: null,
      setupUrl: "https://ollama.com/download",
      onCheckModels: vi.fn<() => Promise<void>>().mockResolvedValue(),
      onPullModel: vi.fn<(model: string) => Promise<void>>().mockResolvedValue(),
      llamacppStatus: { state: "idle" as const, binary_present: false, loaded_model: null, last_error: null, models_directory: "" },
      onDownloadGGUF: vi.fn().mockResolvedValue(undefined),
      onClose: vi.fn(),
    };

    const { rerender } = render(<SettingsPanel {...props} settings={initialSettings} />);
    // Keep a local theme edit, then simulate a model auto-selection and a
    // concurrent theme change arriving while this dialog remains mounted.
    await user.click(screen.getByRole("combobox", { name: "Theme" }));
    // The listbox portal mounts asynchronously; a synchronous getByRole here
    // raced it under CI load elsewhere in this file already accounts for the
    // same delay with waitFor (lines below) -- this lookup did not.
    await user.click(await screen.findByRole("option", { name: "System" }));
    rerender(<SettingsPanel {...props} settings={latestSettings} />);
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      revision: 3,
      appearance: { theme: "system" },
      models: expect.objectContaining({ chat: "gguf:demo.Q4_K_M.gguf", title: null }),
    }));
  });

  it("uses rounded local-model choices instead of editable model tag fields", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      appearance: { theme: "dark" },
      models: { chat: null, title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1, system_instructions: "" },
      memory: { enabled: true },
      translation: { enabled: false, target_language: "Spanish" },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b", "local-chat:13b"],
      models: [{ name: "local-chat:7b" }, { name: "local-chat:13b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };

    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole("checkbox", { name: /follow-up suggestions/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "AI Model" }));

    expect(screen.getByText(/Choose a local model or a configured cloud provider/)).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Chat model tag" })).not.toBeInTheDocument();
    const picker = screen.getByRole("combobox", { name: "Chat model" });
    picker.focus();
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "local-chat:13b" })).toHaveAttribute("data-highlighted"));
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("option", { name: "local-chat:7b" })).toHaveAttribute("data-highlighted"));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      models: expect.objectContaining({ chat: "local-chat:7b", title: null }),
    }));
  });

  it("preserves the configured chat model when saving with an empty model inventory", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      appearance: { theme: "dark" },
      models: { chat: "gguf:mistral-7b.gguf", title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1, system_instructions: "" },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: [],
      models: [],
      connection: { success: false, status: "error", message: "Ollama is not running." },
    };

    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    // An unrelated edit, e.g. changing the theme, must not wipe the still-valid
    // configured chat model just because the inventory came back empty.
    await user.click(screen.getByRole("combobox", { name: "Theme" }));
    await user.click(await screen.findByRole("option", { name: "Light" }));
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      models: expect.objectContaining({ chat: "gguf:mistral-7b.gguf", title: null }),
    }));
  });

  it("shows an active spinner and progress message while pulling the default translation model", async () => {
    const user = userEvent.setup();
    const settings: CortexSettings = {
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      translation: { enabled: true, target_language: "Spanish" },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b"],
      models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };

    const { container } = render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={vi.fn<(next: CortexSettings) => Promise<void>>().mockResolvedValue()}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy
        modelProgress={{ model: "translategemma:4b", status: "downloading model layers", percent: 42 }}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Translation" }));

    expect(screen.getByRole("button", { name: /Installing/ })).toBeDisabled();
    expect(screen.getByRole("status", { name: "Model installation status" })).toHaveTextContent("downloading model layers");
    expect(screen.getByRole("status", { name: "Model installation status" })).toHaveTextContent("42%");
    expect(container.querySelector(".translation-install-button .loading-spinner")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "System" }));
    expect(screen.getByRole("status", { name: "Model operation progress" })).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".model-progress-spinner")).toBeInTheDocument();
  });

  it("lets a user turn automatic safe computation off", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      execution: { automatic_compute: true },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b"],
      models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    const toggle = screen.getByRole("checkbox", { name: "Use safe computation automatically" });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      execution: { automatic_compute: false },
    }));
  });

  it("lets a user bypass Cortex's default system prompt", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1, system_instructions: "", bypass_system_prompt: false },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b"],
      models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    const toggle = screen.getByRole("checkbox", { name: "Bypass Cortex's default system prompt" });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ bypass_system_prompt: true }),
    }));
  });

  it("blocks GGUF downloads until an edited folder is saved", async () => {
    const user = userEvent.setup();
    const onDownloadGGUF = vi.fn().mockResolvedValue(undefined);
    const settings: CortexSettings = {
      models: { chat: null, title: null, gguf_directory: "C:\\models\\old" },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: [],
      models: [],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "C:\\models\\old" }}
        onDownloadGGUF={onDownloadGGUF}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "System" }));
    const directory = screen.getByRole("textbox", { name: "GGUF models folder" });
    await user.clear(directory);
    await user.type(directory, "C:\\models\\new");
    await user.type(screen.getByLabelText("Repo id"), "owner/model");
    await user.type(screen.getByLabelText("File name"), "model.Q4_K_M.gguf");

    const download = screen.getByRole("button", { name: "Download model" });
    expect(download).toBeDisabled();
    expect(screen.getByText(/Save the folder setting before downloading/)).toHaveAttribute("role", "status");
    expect(onDownloadGGUF).not.toHaveBeenCalled();
  });
  it("does not read a cleared number field as zero", async () => {
    // Number("") is 0. Clearing a field to retype it wrote a real zero into
    // the draft: below the server's minimum for the context window, and for
    // the seed a *valid* value that silently turned "-1, keep replies varied"
    // into a pinned seed.
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1, system_instructions: "", bypass_system_prompt: false },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b"],
      models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /AI Model/ }));
    await user.clear(screen.getByLabelText("Context window"));
    await user.clear(screen.getByLabelText("Seed"));
    // Clearing wrote nothing into the draft, so there is nothing to save yet.
    expect(screen.getByRole("button", { name: "Save settings" })).toBeDisabled();
    await user.click(screen.getByLabelText(/Bypass Cortex's default system prompt/));
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ num_ctx: 4096, seed: -1 }),
    }));
  });

  it("still accepts a retyped number", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    const settings: CortexSettings = {
      models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" },
      generation: { temperature: 0.7, num_ctx: 4096, seed: -1, system_instructions: "", bypass_system_prompt: false },
    };
    const models: ModelResponse = {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b"],
      models: [{ name: "local-chat:7b" }],
      connection: { success: true, status: "connected", message: "Connected." },
    };
    render(
      <SettingsPanel
        settings={settings}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /AI Model/ }));
    const seed = screen.getByLabelText("Seed");
    await user.clear(seed);
    await user.type(seed, "42");
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ seed: 42 }),
    }));
  });
  function renderModelSettings(generation: CortexSettings["generation"], models?: ModelResponse) {
    const onSave = vi.fn<(settings: CortexSettings) => Promise<void>>().mockResolvedValue();
    render(
      <SettingsPanel
        settings={{ models: { chat: "local-chat:7b", title: null, translation: "translategemma:4b" }, generation }}
        memos={[]}
        saving={false}
        memoryBusy={false}
        onSave={onSave}
        onAddMemory={vi.fn<(memo: string) => Promise<void>>().mockResolvedValue()}
        onReplaceMemory={vi.fn<(memos: string[]) => Promise<void>>().mockResolvedValue()}
        onClearMemory={vi.fn<() => Promise<void>>().mockResolvedValue()}
        models={models ?? {
          required_models: [],
          optional_models: [],
          installed_models: ["local-chat:7b"],
          models: [{ name: "local-chat:7b" }],
          connection: { success: true, status: "connected", message: "Connected." },
        }}
        modelBusy={false}
        modelProgress={null}
        setupUrl="https://ollama.com/download"
        onCheckModels={vi.fn<() => Promise<void>>().mockResolvedValue()}
        onPullModel={vi.fn<(model: string) => Promise<void>>().mockResolvedValue()}
        llamacppStatus={{ state: "idle", binary_present: false, loaded_model: null, last_error: null, models_directory: "" }}
        onDownloadGGUF={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    return onSave;
  }

  it("describes each chat model with what tells it apart instead of a generic note", async () => {
    const user = userEvent.setup();
    renderModelSettings({}, {
      required_models: [],
      optional_models: [],
      installed_models: ["local-chat:7b", "gguf:coder.Q8_0.gguf"],
      models: [
        { name: "local-chat:7b", parameter_size: "7B", quantization_level: "Q4_K_M", size: 4_100_000_000, supports_vision: true, source: "ollama" },
        { name: "gguf:coder.Q8_0.gguf", quantization_level: "Q8_0", source: "gguf" },
      ],
      connection: { success: true, status: "connected", message: "Connected." },
    });

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    const picker = screen.getByRole("combobox", { name: "Chat model" });
    expect(picker).toHaveTextContent("Ollama · 7B · Q4_K_M · 3.8 GB · Vision");
    expect(screen.queryByText("Installed locally")).not.toBeInTheDocument();

    await user.click(picker);
    expect(await screen.findByRole("option", { name: "coder.Q8_0.gguf (GGUF)" })).toHaveTextContent("GGUF file · Q8_0");
  });

  it("edits generation defaults with presets, context sizes, and per-field resets", async () => {
    const user = userEvent.setup();
    const onSave = renderModelSettings({ temperature: 0.7, top_p: 0.9, top_k: 40, repeat_penalty: 1.1, num_ctx: 8192, seed: -1 });

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    const style = screen.getByRole("radiogroup", { name: "Response style" });
    expect(within(style).getByRole("radio", { name: "Balanced" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Restore defaults" })).not.toBeInTheDocument();

    await user.click(within(style).getByRole("radio", { name: "Creative" }));
    expect(screen.getByRole("slider", { name: "Temperature" })).toHaveValue("1");
    expect(screen.getByRole("slider", { name: "Top K" })).toHaveValue("80");

    await user.click(screen.getByRole("radio", { name: "32,768 tokens" }));
    expect(screen.getByLabelText("Context window")).toHaveValue("32,768");

    // Pulling one knob off the preset reads as a custom mix, not a preset.
    await user.click(screen.getByRole("button", { name: "Reset Temperature to 0.70" }));
    expect(within(style).queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    expect(screen.getByText("Custom mix")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ temperature: 0.7, top_p: 0.95, top_k: 80, repeat_penalty: 1.1, num_ctx: 32768, seed: -1 }),
    }));

    await user.click(screen.getByRole("button", { name: "Restore defaults" }));
    expect(within(style).getByRole("radio", { name: "Balanced" })).toBeChecked();
    expect(screen.getByLabelText("Context window")).toHaveValue("8,192");
  });

  it("clears a pinned seed back to random replies", async () => {
    const user = userEvent.setup();
    const onSave = renderModelSettings({ temperature: 0.7, num_ctx: 4096, seed: 42 });

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    const seed = screen.getByLabelText("Seed");
    expect(seed).toHaveValue("42");
    await user.clear(seed);
    await user.tab();
    expect(seed).toHaveValue("");
    expect(seed).toHaveAttribute("placeholder", "Random");

    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ seed: -1 }),
    }));
  });

  it("settles an out-of-range context window on the nearest legal size", async () => {
    const user = userEvent.setup();
    const onSave = renderModelSettings({ num_ctx: 8192 });

    await user.click(screen.getByRole("button", { name: "AI Model" }));
    const context = screen.getByLabelText("Context window");
    await user.clear(context);
    await user.type(context, "999999");
    await user.tab();
    expect(context).toHaveValue("65,536");

    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ num_ctx: 65536 }),
    }));
  });
});
