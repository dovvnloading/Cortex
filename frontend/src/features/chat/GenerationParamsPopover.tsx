import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";
import type { GenerationOptionsOverride, GenerationSettings } from "../../../../contracts/cortex-api";
import { CLOUD_SAMPLING_NOTE, normalizeOverride, resolveGenerationValues, type GenerationValues, type ParamKey } from "../../lib/generationParams";
import {
  ContextWindowField,
  PresetPicker,
  SamplingField,
  SeedField,
  type GenerationPatch,
} from "../generation/GenerationControls";
import { Popover, PopoverContent } from "../../shared/ui/Popover";

type Props = {
  value: GenerationOptionsOverride | null;
  defaults: GenerationSettings;
  disabled?: boolean;
  cloud?: boolean;
  onChange: (next: GenerationOptionsOverride | null) => void;
};

const ADVANCED_FIELDS: readonly ParamKey[] = ["top_k", "repeat_penalty", "seed"];

export function GenerationParamsPopover({ value, defaults, disabled = false, cloud = false, onChange }: Props) {
  const baseline = resolveGenerationValues(defaults);
  const override = normalizeOverride(value, baseline);
  const overriddenCount = cloud ? Number(override?.num_ctx != null) : Object.keys(override ?? {}).length;

  return (
    <Popover.Root>
      <Popover.Trigger
        className={`params-trigger${overriddenCount ? " params-trigger-active icon-button-active" : ""}`}
        aria-label="Generation parameters for this chat"
        title={overriddenCount
          ? `${overriddenCount} ${overriddenCount === 1 ? "parameter differs" : "parameters differ"} from your defaults`
          : "Generation parameters for this chat"}
        disabled={disabled}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        <span>Parameters</span>
        {overriddenCount > 0 && <span className="params-trigger-dot" aria-hidden="true" />}
      </Popover.Trigger>
      <PopoverContent className="params-popover" aria-label="Generation parameters" side="top" align="start" sideOffset={10}>
        {/* Mounted only while open, so each opening starts from the current overrides. */}
        {cloud
          ? <CloudParamsPanel override={override} baseline={baseline} onChange={onChange} />
          : <ParamsPanel override={override} baseline={baseline} onChange={onChange} />}
      </PopoverContent>
    </Popover.Root>
  );
}

type ParamsPanelProps = {
  override: GenerationOptionsOverride | null;
  baseline: GenerationValues;
  onChange: (next: GenerationOptionsOverride | null) => void;
};

function ParamsHeader({ modified, onReset }: { modified: boolean; onReset: () => void }) {
  return (
    <div className="params-popover-header">
      <div className="params-popover-title">
        <strong>Chat parameters</strong>
        <small>{modified ? "This chat differs from your defaults." : "This chat uses your defaults."}</small>
      </div>
      {modified && (
        <button className="params-reset" type="button" aria-label="Reset to defaults" title="Use your defaults for this chat" onClick={onReset}>
          <RotateCcw size={12} aria-hidden="true" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
}

function ParamsHint() {
  return <p className="params-popover-hint">Saved on this device for this chat. Defaults for every chat live in Settings → AI Model.</p>;
}

function CloudParamsPanel({ override, baseline, onChange }: ParamsPanelProps) {
  const idPrefix = `cloud-chat-params-${useId().replace(/[^\w-]/g, "")}`;
  const apply = (patch: GenerationPatch) => onChange(normalizeOverride({ ...override, ...patch }, baseline));

  return (
    <>
      {/* Sampling overrides remain available if the chat returns to a local
          model. Reset only the context budget that this panel exposes. */}
      <ParamsHeader modified={override?.num_ctx != null} onReset={() => apply({ num_ctx: baseline.num_ctx })} />
      <div className="params-popover-body">
        <p className="muted-note">{CLOUD_SAMPLING_NOTE}</p>
        <ContextWindowField cloud idPrefix={idPrefix} values={resolveGenerationValues(baseline, override)} defaults={baseline} onChange={apply} />
      </div>
      <ParamsHint />
    </>
  );
}

function ParamsPanel({ override, baseline, onChange }: ParamsPanelProps) {
  const idPrefix = `chat-params-${useId().replace(/[^\w-]/g, "")}`;
  const values = resolveGenerationValues(baseline, override);
  const advancedChanges = ADVANCED_FIELDS.filter((field) => override?.[field] != null).length;
  // Open on arrival when an advanced value is overridden, so no override is
  // ever hidden without a trace; after that the section is the user's to fold.
  const [advancedOpen, setAdvancedOpen] = useState(advancedChanges > 0);
  const advancedId = `${idPrefix}-advanced`;

  const apply = (patch: GenerationPatch) => onChange(normalizeOverride({ ...(override ?? {}), ...patch }, baseline));
  const fieldProps = { idPrefix, values, defaults: baseline, onChange: apply };

  return (
    <>
      <ParamsHeader modified={Boolean(override)} onReset={() => onChange(null)} />

      <div className="params-popover-body">
        <PresetPicker idPrefix={idPrefix} values={values} onChange={apply} />
        <SamplingField field="temperature" {...fieldProps} />
        <SamplingField field="top_p" {...fieldProps} />
        <ContextWindowField {...fieldProps} />

        <div className="params-advanced">
          <button
            className="params-advanced-toggle"
            type="button"
            aria-expanded={advancedOpen}
            aria-controls={advancedId}
            onClick={() => setAdvancedOpen((current) => !current)}
          >
            <span>Advanced</span>
            <small>{advancedChanges ? `${advancedChanges} changed` : "Top K, repeat penalty, seed"}</small>
            <ChevronDown aria-hidden="true" size={14} />
          </button>
          {advancedOpen && (
            <div id={advancedId} className="params-advanced-body">
              <SamplingField field="top_k" {...fieldProps} />
              <SamplingField field="repeat_penalty" {...fieldProps} />
              <SeedField {...fieldProps} />
            </div>
          )}
        </div>
      </div>

      <ParamsHint />
    </>
  );
}
