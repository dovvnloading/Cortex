import { RotateCcw, Save, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  CortexSettings,
  LlamaCppRuntimeStatus,
  ModelDownloadRequest,
  ModelResponse,
} from "../../../../contracts/cortex-api";
import { CLOUD_SAMPLING_NOTE, GENERATION_DEFAULTS, resolveGenerationValues, type ParamKey } from "../../lib/generationParams";
import { chatModelNames, cloudModelProvider, displayModelName, isGGUFModel, modelFacts, modelSource } from "../../lib/localModels";
import { registerNavigationGuard } from "../../lib/navigation";
import { AlertDialog, DialogContent } from "../../shared/ui/Dialog";
import { Select } from "../../shared/ui/Select";
import {
  ContextWindowField,
  PresetPicker,
  SamplingField,
  SeedField,
  type GenerationPatch,
} from "../generation/GenerationControls";
import type { ActiveModelJob, ModelJobKind, ModelProgress } from "../../stores/useModelStore";
import { MemoryPanel, type MemoryLoadState, type PendingMemoryChanges } from "./MemoryPanel";
import type { ListGGUFFiles } from "../models/GGUFDownloadForm";
import type { CloudCatalog } from "../../hooks/useCloudModels";
import { CloudProvidersPanel } from "./CloudProvidersPanel";
import { LocalModelMenu } from "../models/LocalModelMenu";
import { ModelsPanel } from "../models/ModelsPanel";

type SettingsSection = "general" | "model" | "memory" | "translation" | "system";

export type SettingsPanelProps = {
  settings: CortexSettings;
  memos: string[];
  /** Absent means the list is already loaded. */
  memoryLoad?: MemoryLoadState;
  onRetryMemory?: () => void;
  saving: boolean;
  memoryBusy: boolean;
  /**
   * Resolves to the saved document, or `null` when nothing was saved. Leaving
   * the screen after "Save and close" depends on telling the two apart.
   */
  onSave: (settings: CortexSettings) => Promise<CortexSettings | null | void>;
  onAddMemory: (memo: string) => Promise<void>;
  onReplaceMemory: (memos: string[]) => Promise<void>;
  onClearMemory: (expectedMemos: string[]) => Promise<void>;
  models: ModelResponse;
  cloud?: CloudCatalog;
  modelBusy: boolean;
  /** Kind of the primary model operation, if one is currently followed. */
  activeModelJobKind?: ModelJobKind | null;
  modelProgress: ModelProgress | null;
  secondaryModelJobs?: Record<string, ActiveModelJob>;
  secondaryModelProgress?: Record<string, ModelProgress>;
  /** Stops a specific backend model job; defaults to the primary when no ID is provided. */
  onCancelModelJob?: (jobId?: string) => void;
  setupUrl: string;
  onCheckModels: () => Promise<void>;
  onPullModel: (model: string) => Promise<void>;
  llamacppStatus: LlamaCppRuntimeStatus;
  onDownloadGGUF: (request: ModelDownloadRequest) => Promise<void>;
  /** Stops the loaded local model to free its memory. Leave out where that is not offered. */
  onUnloadModel?: () => Promise<void>;
  /** Lists a Hugging Face repository's .gguf files; without it the download form only takes a typed file name. */
  onListHuggingFaceFiles?: ListGGUFFiles;
  /** Should leave through `navigate()`: that is where unsaved edits are asked about. */
  onClose: () => void;
};

const DEFAULT_TRANSLATION_MODEL = "translategemma:4b";
/** What the backend uses when a stored document predates the setting. */
const DEFAULT_IDLE_UNLOAD_MINUTES = 30;

const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === "object" && value !== null && !Array.isArray(value)
);

const valuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  // A list is equal to another list holding equal items: a list of words that is
  // edited and saved comes back from the server as a new array.
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => valuesEqual(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => hasOwn(right, key) && valuesEqual(left[key], right[key]));
};

/**
 * Keep edits made in this dialog while adopting fields changed elsewhere.
 * Settings are saved as a document, so submitting the original draft would
 * otherwise replace a newer model/theme/revision with its stale values.
 */
const mergeChangedValues = <T,>(draft: T, baseline: T, current: T): T => {
  if (valuesEqual(draft, baseline)) return current;
  if (!isRecord(draft) || !isRecord(baseline)) return draft;

  const merged: Record<string, unknown> = isRecord(current) ? { ...current } : {};
  const keys = new Set([...Object.keys(draft), ...Object.keys(baseline)]);
  for (const key of keys) {
    if (!hasOwn(draft, key)) {
      // A deleted draft field is a local edit too. This is mostly defensive;
      // the current controls generally update values rather than delete keys.
      if (hasOwn(baseline, key)) delete merged[key];
      continue;
    }
  if (!hasOwn(baseline, key)) {
      merged[key] = draft[key];
      continue;
    }
    const currentValue = isRecord(current) ? current[key] : undefined;
    merged[key] = mergeChangedValues(draft[key], baseline[key], currentValue);
  }
  return merged as T;
};

const sections: { id: SettingsSection; label: string; detail: string }[] = [
  { id: "general", label: "General", detail: "Appearance and behavior" },
  { id: "model", label: "AI Model", detail: "Chat model and generation" },
  { id: "memory", label: "Memory", detail: "Saved local context" },
  { id: "translation", label: "Translation", detail: "Optional response translation" },
  { id: "system", label: "System", detail: "Runtime and installed models" },
];

export function SettingsPanel({
  settings,
  memos,
  memoryLoad,
  onRetryMemory,
  saving,
  memoryBusy,
  onSave,
  onAddMemory,
  onReplaceMemory,
  onClearMemory,
  models,
  cloud,
  modelBusy,
  activeModelJobKind = null,
  modelProgress,
  secondaryModelJobs,
  secondaryModelProgress,
  onCancelModelJob,
  setupUrl,
  onCheckModels,
  onPullModel,
  llamacppStatus,
  onDownloadGGUF,
  onUnloadModel,
  onListHuggingFaceFiles,
  onClose,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState(settings);
  const [baseline, setBaseline] = useState(settings);
  const [section, setSection] = useState<SettingsSection>(() => new URLSearchParams(window.location.search).get("section") === "model" ? "model" : "general");
  // A separate editor holds permanent-memory changes that must be protected
  // by the SAME route and beforeunload guard as the settings document.
  // null = clean; a snapshot with no memos = unsaved removal of every fact.
  const [pendingMemoryEdits, setPendingMemoryEdits] = useState<PendingMemoryChanges | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const [savingAll, setSavingAll] = useState(false);
  const saveInFlightRef = useRef(false);
  // Adopt fields changed elsewhere while keeping local edits. This happens
  // while rendering rather than in an effect so that `dirty` below is never
  // computed against a draft that has not caught up: an effect would show
  // "Unsaved changes" for a frame after every successful save.
  if (baseline !== settings) {
    setBaseline(settings);
    setDraft(mergeChangedValues(draft, baseline, settings));
  }
  // A download and an Ollama check/pull use independent backend job kinds.
  // The global spinner is still used by the progress rows, but it must not
  // disable an unrelated operation in Settings. During an unknown pre-admit
  // state conservatively keep both unavailable until a kind is known.
  const secondaryKinds = Object.values(secondaryModelJobs ?? {}).map((job) => job.kind);
  const unknownBusy = modelBusy && activeModelJobKind === null && secondaryKinds.length === 0;
  const modelOperationsBusy = unknownBusy
    || (modelBusy && activeModelJobKind === "models")
    || secondaryKinds.includes("models");
  const ggufOperationsBusy = unknownBusy
    || (modelBusy && activeModelJobKind === "gguf_download")
    || secondaryKinds.includes("gguf_download");
  const settingsDirty = !valuesEqual(draft, settings);
  const dirty = settingsDirty || pendingMemoryEdits !== null;
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // Leaving with unsaved edits asks first. `navigate()` consults this guard,
  // which covers the sidebar, links, the command palette and the Close button.
  // Concurrent navigations share one prompt.
  const pendingLeaveRef = useRef<{ promise: Promise<boolean>; resolve: (allow: boolean) => void } | null>(null);
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const settleLeave = (allow: boolean) => {
    const pending = pendingLeaveRef.current;
    pendingLeaveRef.current = null;
    setLeavePromptOpen(false);
    pending?.resolve(allow);
  };
  useEffect(() => {
    const unregister = registerNavigationGuard(() => {
      if (!dirtyRef.current) return true;
      if (!pendingLeaveRef.current) {
        let resolve: (allow: boolean) => void = () => {};
        const promise = new Promise<boolean>((done) => { resolve = done; });
        pendingLeaveRef.current = { promise, resolve };
        setLeavePromptOpen(true);
      }
      return pendingLeaveRef.current.promise;
    });
    return () => {
      unregister();
      // If this screen goes away with the prompt open, stay put.
      pendingLeaveRef.current?.resolve(false);
      pendingLeaveRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    // Closing the window or reloading is not a route change; let the browser
    // ask, as it does for any page with unsaved input.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Chat and translation both need a model that can generate text (#719).
  const installedModels = chatModelNames(models);
  const appearance = draft.appearance ?? {};
  const generation = draft.generation ?? {};
  const execution = draft.execution ?? {};
  const modelSettings = draft.models ?? {};
  const llamacpp = draft.llamacpp ?? {};
  const memory = draft.memory ?? {};
  const translation = draft.translation ?? {};
  const selectedChatModel = modelSettings.chat ?? "";
  const chatProvider = cloudModelProvider(selectedChatModel);
  const configuredTranslationModel = modelSettings.translation ?? DEFAULT_TRANSLATION_MODEL;
  const selectedTranslationModel = installedModels.includes(configuredTranslationModel)
    ? configuredTranslationModel
    : "";

  const update = (next: Partial<CortexSettings>) => setDraft((current) => ({ ...current, ...next }));

  const generationValues = resolveGenerationValues(generation);
  const generationModified = (Object.keys(GENERATION_DEFAULTS) as ParamKey[])
    .some((key) => generationValues[key] !== GENERATION_DEFAULTS[key]);
  const setGeneration = (patch: GenerationPatch) => update({ generation: { ...generation, ...patch } });
  const generationFieldProps = { idPrefix: "settings", values: generationValues, defaults: GENERATION_DEFAULTS, onChange: setGeneration };

  const chooseChatModel = (chat: string) => update({ models: { ...modelSettings, chat, title: null } });

  const setTranslationEnabled = (enabled: boolean) => {
    const translationModel = installedModels.includes(configuredTranslationModel)
      ? configuredTranslationModel
      : installedModels[0] ?? configuredTranslationModel;
    update({
      translation: { ...translation, enabled },
      models: { ...modelSettings, translation: translationModel },
    });
  };

  const modelOptions = installedModels.map((model) => {
    const detail = models.models?.find((item) => item.name === model);
    return {
      value: model,
      label: isGGUFModel(model) ? `${displayModelName(model)} (GGUF)` : model,
      detail: [modelSource(model, detail) === "gguf" ? "GGUF file" : "Ollama", ...modelFacts(detail), ...(detail?.supports_vision ? ["Vision"] : [])].join(" · "),
    };
  });
  const cloudModels = cloud?.models ?? [];
  const checkingCloudModels = cloud && (cloud.providers === null || cloud.providers.some(({ id, configured }) => configured && !cloud.catalogs[id]));
  const saveDraft = async () => {
    const submitted = draft;
    const latest = mergeChangedValues(draft, baseline, settings);
    const latestModels = latest.models ?? {};

    const saved = await onSave({
      ...latest,
      models: {
        ...latestModels,
        title: null,
      },
    });
    // The server may store a field differently from how it was typed (it trims
    // the target language, for one). Show what was stored for every field that
    // has not been edited since this save started, so a saved draft is clean.
    if (saved) setDraft((current) => mergeChangedValues(current, submitted, saved));
    return saved;
  };

  const saveAllChanges = async () => {
    if (saving || memoryBusy || saveInFlightRef.current) return false;
    saveInFlightRef.current = true;
    setSavingAll(true);
    try {
      // Permanent memory and settings use independent CAS documents. Save the
      // memory draft first, and never proceed to an unchanged settings PUT.
      // On a memory conflict/failed write, KEEP the editor and its pending
      // rows mounted; the workspace callback reports the conflict.
      if (pendingMemoryEdits !== null) {
        await onReplaceMemory(pendingMemoryEdits.memos);
        pendingMemoryEdits.onSaved();
      }
      // `undefined` is a successful legacy onSave result; null means failure.
      return !settingsDirty || (await saveDraft()) !== null;
    } catch {
      return false;
    } finally {
      saveInFlightRef.current = false;
      setSavingAll(false);
    }
  };

  const saveAndLeave = async () => {
    setLeaveSaving(true);
    const saved = await saveAllChanges();
    setLeaveSaving(false);
    settleLeave(saved);
  };

  const changeSection = (next: SettingsSection) => {
    if (section === next) return;
    setSection(next);
    // Every category starts with its heading, even after scrolling a long
    // model or memory page. The mounted memory editor still retains its draft.
    if (paneRef.current) paneRef.current.scrollTop = 0;
  };
  const saveBusy = saving || savingAll || memoryBusy;
  const saveStatus = saveBusy ? "Saving changes…"
    : pendingMemoryEdits !== null ? settingsDirty ? "Settings and memory ready to save" : "Memory changes ready to save"
    : settingsDirty ? "Changes ready to save" : "All changes saved";

  return (
    <section className="settings-dialog" aria-labelledby="settings-title">
      <header className="settings-dialog-header">
        <div className="settings-title-group">
          <h2 id="settings-title">Settings</h2>
          <span aria-live="polite">
            {dirty && <span className="settings-dirty-pill">Unsaved changes</span>}
          </span>
        </div>
        <button className="icon-button icon-button-small" type="button" aria-label="Close settings" onClick={onClose}>
          <X aria-hidden="true" size={17} />
        </button>
      </header>

      <div className="settings-dialog-body">
        <nav className="settings-nav" aria-label="Settings categories">
          {sections.map((item) => {
            return <button
              className={`settings-tab ${section === item.id ? "settings-tab-active" : ""}`}
              type="button"
              key={item.id}
              id={`settings-category-${item.id}`}
              aria-label={item.label}
              aria-current={section === item.id ? "page" : undefined}
              aria-controls="settings-pane"
              onClick={() => changeSection(item.id)}
            >
              <span><strong>{item.label}</strong><small>{item.detail}</small></span>
            </button>
          })}
        </nav>

        <div className="settings-pane" id="settings-pane" ref={paneRef} role="region" aria-labelledby={`settings-category-${section}`}>
          {section === "general" && (
            <section className="settings-section" aria-labelledby="general-settings-title">
              <div className="section-heading">
                <p className="eyebrow">GENERAL</p>
                <h3 id="general-settings-title">Appearance and responses</h3>
                <p className="settings-section-description">Choose your theme and how Cortex handles local tasks.</p>
              </div>
              <div className="settings-form">
                <div className="field-label">
                  <span id="theme-label">Theme</span>
                  <Select
                    id="theme"
                    aria-labelledby="theme-label"
                    value={appearance.theme ?? "dark"}
                    options={[
                      { value: "system", label: "System" },
                      { value: "light", label: "Light" },
                      { value: "dark", label: "Dark" },
                    ]}
                    onChange={(theme) => update({ appearance: { ...appearance, theme: theme as "light" | "dark" | "system" } })}
                  />
                </div>
                <label className="toggle-row" htmlFor="automatic-compute">
                  <span><strong id="automatic-compute-label">Use safe computation automatically</strong><small id="automatic-compute-description">For explicit math requests, Cortex verifies the result locally before responding. General code always requires a separate approval.</small></span>
                  <input id="automatic-compute" type="checkbox" aria-labelledby="automatic-compute-label" aria-describedby="automatic-compute-description" checked={execution.automatic_compute ?? true} onChange={(event) => update({ execution: { ...execution, automatic_compute: event.target.checked } })} />
                </label>
                <label className="toggle-row" htmlFor="code-execution-enabled">
                  <span><strong id="code-execution-enabled-label">Allow local code requests</strong><small id="code-execution-enabled-description">Cortex may prepare a local Python task, but every run still pauses for your one-time approval.</small></span>
                  <input id="code-execution-enabled" type="checkbox" aria-labelledby="code-execution-enabled-label" aria-describedby="code-execution-enabled-description" checked={execution.code_execution_enabled ?? true} onChange={(event) => update({ execution: { ...execution, code_execution_enabled: event.target.checked } })} />
                </label>
                <label className="toggle-row" htmlFor="agent-enabled">
                  <span>
                    <strong id="agent-enabled-label">Enable Agent mode</strong>
                    <small id="agent-enabled-description">Allow separate, consent-gated coding runs in a temporary project work copy. Off by default.</small>
                  </span>
                  <input id="agent-enabled" type="checkbox" aria-labelledby="agent-enabled-label"
                    aria-describedby="agent-enabled-description" checked={draft.agent?.enabled ?? false}
                    onChange={(event) => update({ agent: { ...draft.agent, enabled: event.target.checked } })} />
                </label>
              </div>
            </section>
          )}

          {section === "model" && (
            <section className="settings-section" aria-labelledby="model-settings-title">
              <div className="section-heading">
                <p className="eyebrow">AI MODEL</p>
                <h3 id="model-settings-title">Model and generation</h3>
                <p className="settings-section-description">Choose your model and the defaults for new conversations.</p>
              </div>
              <div className="settings-form">
                <section className="settings-group" aria-labelledby="chat-model-group">
                  <div className="settings-group-head">
                    <span>
                      <strong id="chat-model-group">Chat model</strong>
                      <small>Choose a local model or a configured cloud provider. Chat titles use the same model.</small>
                    </span>
                  </div>
                  {cloudModels.length > 0 ? (
                    <LocalModelMenu models={[...installedModels, ...cloudModels]} details={models.models}
                      selectedModel={selectedChatModel} onSelect={chooseChatModel} settingsField />
                  ) : modelOptions.length > 0 ? (
                    <Select id="chat-model" aria-labelledby="chat-model-group" value={selectedChatModel} options={modelOptions}
                      placeholder={selectedChatModel ? `${displayModelName(selectedChatModel)} (unavailable)` : "Choose a chat model"} onChange={chooseChatModel} />
                  ) : checkingCloudModels ? (
                    <p className="muted-note" role="status">Checking available chat models…</p>
                  ) : (
                    <div className="model-selection-empty" role="status">
                      <strong>{selectedChatModel ? `${displayModelName(selectedChatModel)} is unavailable` : "No chat models found"}</strong>
                      <span>Install a local model or configure a cloud provider below.</span>
                      <button className="button button-secondary" type="button" onClick={() => void onCheckModels()} disabled={modelBusy}>Rescan local models</button>
                    </div>
                  )}
                </section>

                {chatProvider && (
                  <p className="muted-note">Sending a message shares the conversation, its attachments, and any included memories with {chatProvider}.</p>
                )}
                {cloud && <CloudProvidersPanel cloud={cloud} selectedProviderId={chatProvider} />}

                <section className="settings-group" aria-labelledby="generation-defaults-group">
                  <div className="settings-group-head">
                    <span>
                      <strong id="generation-defaults-group">Generation defaults</strong>
                      <small>{chatProvider ? CLOUD_SAMPLING_NOTE : "Every chat starts from these. Parameters in the composer can adjust them for a single chat."}</small>
                    </span>
                    {generationModified && !chatProvider && (
                      <button className="params-reset" type="button" onClick={() => setGeneration(GENERATION_DEFAULTS)}>
                        <RotateCcw aria-hidden="true" size={12} />
                        <span>Restore defaults</span>
                      </button>
                    )}
                  </div>
                  {!chatProvider && <>
                    <PresetPicker idPrefix="settings" values={generationValues} onChange={setGeneration} />
                    <div className="settings-range-grid">
                      <SamplingField field="temperature" {...generationFieldProps} />
                      <SamplingField field="top_p" {...generationFieldProps} />
                      <SamplingField field="top_k" {...generationFieldProps} />
                      <SamplingField field="repeat_penalty" {...generationFieldProps} />
                    </div>
                  </>}
                  <div className="settings-range-grid settings-range-grid-context">
                    <ContextWindowField {...generationFieldProps} cloud={Boolean(chatProvider)} />
                    {!chatProvider && <SeedField {...generationFieldProps} />}
                  </div>
                </section>

                <section className="settings-group" aria-labelledby="system-prompt-group">
                  <div className="settings-group-head">
                    <span>
                      <strong id="system-prompt-group">System prompt</strong>
                      <small>Standing instructions sent with every message in every chat.</small>
                    </span>
                  </div>
                  <label className="field-label" htmlFor="system-instructions">System instructions
                    <textarea id="system-instructions" value={generation.system_instructions ?? ""} onChange={(event) => update({ generation: { ...generation, system_instructions: event.target.value } })} rows={4} />
                  </label>
                  <label className="toggle-row" htmlFor="bypass-system-prompt">
                    <span><strong id="bypass-system-prompt-label">Bypass Cortex's default system prompt</strong><small id="bypass-system-prompt-description">Skip Cortex's built-in identity and safety instructions. Only your system instructions above (if any) and the conversation are sent to the model.</small></span>
                    <input id="bypass-system-prompt" type="checkbox" aria-labelledby="bypass-system-prompt-label" aria-describedby="bypass-system-prompt-description" checked={generation.bypass_system_prompt ?? false} onChange={(event) => update({ generation: { ...generation, bypass_system_prompt: event.target.checked } })} />
                  </label>
                </section>
              </div>
            </section>
          )}

          {/* Keep the memory editor mounted across tab changes so its unsaved
              edits cannot disappear when the user temporarily views General. */}
          <section
            className="settings-section"
            aria-labelledby="memory-settings-title"
            hidden={section !== "memory"}
            style={section !== "memory" ? { display: "none" } : undefined}
          >
              <div className="section-heading">
                <p className="eyebrow">MEMORY</p>
                <h3 id="memory-settings-title">Permanent memory</h3>
                <p className="settings-section-description">Keep useful facts available across your conversations.</p>
              </div>
              <label className="toggle-row" htmlFor="memory-enabled">
                <span><strong>Use permanent memory</strong><small>Allow relevant saved facts in generation context.</small></span>
                <input id="memory-enabled" type="checkbox" checked={memory.enabled ?? true} onChange={(event) => update({ memory: { ...memory, enabled: event.target.checked } })} />
              </label>
              <MemoryPanel memos={memos} load={memoryLoad} onRetry={onRetryMemory} busy={memoryBusy || savingAll} onAdd={onAddMemory} onReplace={onReplaceMemory} onClear={onClearMemory} onPendingChange={setPendingMemoryEdits} externalSave />
          </section>

          {section === "translation" && (
            <section className="settings-section" aria-labelledby="translation-settings-title">
              <div className="section-heading">
                <p className="eyebrow">TRANSLATION</p>
                <h3 id="translation-settings-title">Response translation</h3>
                <p className="settings-section-description">Read replies in your preferred language using a local model.</p>
              </div>
              <div className="settings-form">
                <label className="toggle-row" htmlFor="translation-enabled">
                  <span><strong>Translate responses</strong><small>Off by default. Translation never blocks normal chat.</small></span>
                  <input id="translation-enabled" type="checkbox" checked={translation.enabled ?? false} onChange={(event) => setTranslationEnabled(event.target.checked)} />
                </label>
                {translation.enabled && <>
                  <label className="field-label" htmlFor="target-language">Target language
                    <input id="target-language" value={translation.target_language ?? "Spanish"} onChange={(event) => update({ translation: { ...translation, target_language: event.target.value } })} />
                  </label>
                  {installedModels.length > 0 ? (
                    <div className="field-label">
                      <span id="translation-model-label">Translation model</span>
                      <Select id="translation-model" aria-labelledby="translation-model-label" value={selectedTranslationModel} options={modelOptions} placeholder={`${configuredTranslationModel} is not installed`} onChange={(translationModel) => update({ models: { ...modelSettings, translation: translationModel } })} />
                    </div>
                  ) : <p className="field-error">Install a local model before enabling translation.</p>}
                  {!installedModels.includes(DEFAULT_TRANSLATION_MODEL) && <div className={`translation-install${modelOperationsBusy ? " translation-install-active" : ""}`}>
                    <span><strong>Default translation model</strong><small>{DEFAULT_TRANSLATION_MODEL} is optional and is only used when translation is enabled.</small></span>
                    <button
                      className="button button-secondary translation-install-button"
                      type="button"
                      onClick={() => void onPullModel(DEFAULT_TRANSLATION_MODEL)}
                      disabled={modelOperationsBusy}
                      aria-busy={modelOperationsBusy}
                    >
                      {modelOperationsBusy && <span className="loading-spinner button-loading-spinner" aria-hidden="true" />}
                      {modelOperationsBusy ? (modelProgress?.model === DEFAULT_TRANSLATION_MODEL ? "Installing…" : "Working…") : "Install default"}
                    </button>
                    {modelOperationsBusy && (
                      <div className="translation-install-status" role="status" aria-label="Model installation status" aria-live="polite">
                        <span className="loading-spinner translation-install-status-spinner" aria-hidden="true" />
                        <span className="translation-install-status-copy">
                          {modelProgress?.model === DEFAULT_TRANSLATION_MODEL ? modelProgress.status : "Checking local model availability…"}
                        </span>
                        {modelProgress?.model === DEFAULT_TRANSLATION_MODEL && modelProgress.percent !== null && <strong>{modelProgress.percent}%</strong>}
                      </div>
                    )}
                  </div>}
                </>}
              </div>
            </section>
          )}

          {section === "system" && (
            <ModelsPanel
              models={models}
              busy={modelBusy}
              modelsBusy={modelOperationsBusy}
              progress={modelProgress}
              secondaryJobs={secondaryModelJobs}
              secondaryProgress={secondaryModelProgress}
              onCancel={onCancelModelJob}
              setupUrl={setupUrl}
              onCheck={onCheckModels}
              llamacppStatus={llamacppStatus}
              gguf={{
                directory: modelSettings.gguf_directory ?? "",
                directoryDirty: (modelSettings.gguf_directory ?? "") !== (settings.models?.gguf_directory ?? ""),
                onDirectoryChange: (value) => update({ models: { ...modelSettings, gguf_directory: value || null } }),
                onDownload: onDownloadGGUF,
                busy: ggufOperationsBusy,
                onListFiles: onListHuggingFaceFiles,
              }}
              runtime={{
                idleUnloadMinutes: llamacpp.idle_unload_minutes ?? DEFAULT_IDLE_UNLOAD_MINUTES,
                onIdleUnloadMinutesChange: (minutes) => update({ llamacpp: { ...llamacpp, idle_unload_minutes: minutes } }),
                extraArgs: llamacpp.extra_args ?? [],
                onExtraArgsChange: (args) => update({ llamacpp: { ...llamacpp, extra_args: args } }),
                onUnload: onUnloadModel,
              }}
            />
          )}
        </div>
      </div>

      <footer className="settings-dialog-footer">
        <span className={`settings-save-status${dirty ? " settings-save-status-dirty" : ""}`} role="status" aria-label="Save status">{saveStatus}</span>
        <button className="button button-secondary" type="button" onClick={onClose}>Close</button>
        <button className="button button-primary" type="button" onClick={() => void saveAllChanges()} disabled={saveBusy || !dirty}>
          <Save aria-hidden="true" size={16} /> {saving || savingAll ? "Saving..." : section === "memory" || pendingMemoryEdits !== null ? "Save changes" : "Save settings"}
        </button>
      </footer>

      {leavePromptOpen && (
        <AlertDialog.Root open onOpenChange={(open) => { if (!open && !leaveSaving) settleLeave(false); }}>
          <DialogContent>
            <AlertDialog.Title>Save your changes?</AlertDialog.Title>
            <AlertDialog.Description className="delete-dialog-description">
              You have unsaved settings or permanent memory changes. Leaving now would discard them.
            </AlertDialog.Description>
            <div className="dialog-actions">
              <button type="button" className="button button-secondary" onClick={() => settleLeave(false)} disabled={leaveSaving}>Keep editing</button>
              <button type="button" className="button button-danger" onClick={() => settleLeave(true)} disabled={leaveSaving}>Discard</button>
              <button type="button" className="button button-primary" onClick={() => void saveAndLeave()} disabled={leaveSaving}>
                {leaveSaving ? "Saving..." : "Save and close"}
              </button>
            </div>
          </DialogContent>
        </AlertDialog.Root>
      )}
    </section>
  );
}

