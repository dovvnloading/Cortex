import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatAttachment } from "../../../../contracts/cortex-api";
import { useModelStore } from "../../stores/useModelStore";
import { MessageComposer, type ComposerPhase } from "./MessageComposer";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function ComposerHarness({
  initialValue = "",
  phase = "ready",
  onSubmit = vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
  onStop = vi.fn(),
  error = null,
  attachments = [],
  onAddAttachments,
  onRemoveAttachment,
  imageInputBlocked = null,
}: {
  initialValue?: string;
  phase?: ComposerPhase;
  onSubmit?: () => Promise<boolean>;
  onStop?: () => void | Promise<void>;
  error?: string | null;
  attachments?: readonly ChatAttachment[];
  onAddAttachments?: (files: File[]) => Promise<void> | void;
  onRemoveAttachment?: (attachmentId: string) => void;
  imageInputBlocked?: string | null;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <MessageComposer
      value={value}
      phase={phase}
      selectedModel="local-chat:7b"
      localModels={["local-chat:7b", "local-chat:13b"]}
      error={error}
      attachments={attachments}
      onAddAttachments={onAddAttachments}
      onRemoveAttachment={onRemoveAttachment}
      imageInputBlocked={imageInputBlocked}
      onValueChange={setValue}
      onSubmit={async () => {
        const accepted = await onSubmit();
        if (accepted) setValue("");
        return accepted;
      }}
      onStop={onStop}
      onSelectModel={vi.fn().mockResolvedValue(true)}
      onGenerationOptionsChange={vi.fn()}
    />
  );
}

describe("MessageComposer", () => {
  it("keeps the toolbar quiet and model-focused", () => {
    render(<ComposerHarness />);

    expect(screen.queryByText("LOCAL ENGINE")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Selected local model: local-chat:7b" })).toBeVisible();
  });

  it("submits once with Enter and clears only after acceptance", async () => {
    const user = userEvent.setup();
    const request = deferred<boolean>();
    const onSubmit = vi.fn(() => request.promise);
    render(<ComposerHarness onSubmit={onSubmit} />);

    const composer = screen.getByLabelText("Message Cortex");
    await user.type(composer, "Keep this draft safe");
    await user.keyboard("{Enter}");

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(composer).toHaveValue("Keep this draft safe");

    request.resolve(true);
    await waitFor(() => expect(composer).toHaveValue(""));
  });

  it("keeps the draft and blocks Enter, Send and Retry pending a model save", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onRetry = vi.fn();
    render(<MessageComposer value="My draft" phase="ready" selectedModel="cloud:lab:alpha" localModels={[]}
      error="Previous send failed." modelBusy onValueChange={vi.fn()} onSubmit={onSubmit} onRetry={onRetry}
      onSelectModel={vi.fn()} onStop={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "Message Cortex" });
    expect(input).toHaveAccessibleDescription(/Saving model settings.*Sending to lab/);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Retry last message" })).toBeDisabled();
    await user.click(input);
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onRetry).not.toHaveBeenCalled();
    expect(input).toHaveValue("My draft");
  });

  it("does not submit on Shift+Enter or during IME composition", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
    render(<ComposerHarness initialValue="Message" onSubmit={onSubmit} />);

    const composer = screen.getByLabelText("Message Cortex");
    composer.focus();
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.compositionStart(composer);
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.compositionEnd(composer);
    fireEvent.keyDown(composer, { key: "Enter" });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("synchronously blocks duplicate Enter and click submissions", async () => {
    const user = userEvent.setup();
    const request = deferred<boolean>();
    const onSubmit = vi.fn(() => request.promise);
    render(<ComposerHarness initialValue="One request" onSubmit={onSubmit} />);

    const composer = screen.getByLabelText("Message Cortex");
    fireEvent.keyDown(composer, { key: "Enter" });
    fireEvent.keyDown(composer, { key: "Enter" });
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    request.resolve(true);
  });

  it("keeps the next draft editable while generating and exposes an idempotent stop action", async () => {
    const user = userEvent.setup();
    const stop = deferred<void>();
    const onStop = vi.fn(() => stop.promise);
    const onSubmit = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
    render(<ComposerHarness phase="generating" onStop={onStop} onSubmit={onSubmit} />);

    const composer = screen.getByLabelText("Message Cortex");
    expect(composer).toBeEnabled();
    await user.type(composer, "A follow-up draft");
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    const stopButton = screen.getByRole("button", { name: "Stop generating" });
    await user.click(stopButton);
    await user.click(stopButton);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(composer).toHaveValue("A follow-up draft\n");
    stop.resolve();
  });

  it("shows non-cancellable finishing work without offering another stop", async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    render(<ComposerHarness phase="finishing" onStop={onStop} />);

    expect(screen.getByText("Finishing response…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Finishing response" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Stop generating" })).not.toBeInTheDocument();
    await user.click(screen.getByLabelText("Message Cortex"));
    await user.keyboard("{Escape}");
    expect(onStop).not.toHaveBeenCalled();
  });

  it("keeps drafting available while the local runtime is unavailable", async () => {
    const user = userEvent.setup();
    render(<ComposerHarness phase="unavailable" />);

    const composer = screen.getByLabelText("Message Cortex");
    await user.type(composer, "Write while reconnecting");
    expect(composer).toHaveValue("Write while reconnecting");
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Selected local model: local-chat:7b" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Generation parameters for this chat" })).toBeEnabled();
  });

  it("keeps a request error beside the composer", () => {
    render(<ComposerHarness initialValue="Preserved" error="The response could not be started. Your message is still here." />);

    expect(screen.getByRole("alert")).toHaveTextContent("Your message is still here.");
    expect(screen.getByLabelText("Message Cortex")).toHaveValue("Preserved");
    expect(screen.getByLabelText("Message Cortex")).toHaveAccessibleDescription(/The response could not be started\. Your message is still here\./);
  });

  it("keeps the file picker inside the composer and forwards the selected file", async () => {
    const user = userEvent.setup();
    const onAddAttachments = vi.fn();
    render(<ComposerHarness onAddAttachments={onAddAttachments} />);

    const file = new File(["# Notes"], "notes.md", { type: "text/markdown" });
    await user.upload(screen.getByLabelText("Attach images or documents"), file);

    expect(onAddAttachments).toHaveBeenCalledWith([file]);
  });

  it("shows attachment chips and blocks send when the selected model cannot accept images", () => {
    const attachment: ChatAttachment = {
      attachment_id: "image-1",
      filename: "photo.png",
      mime_type: "image/png",
      size: 4,
      sha256: "a".repeat(64),
      kind: "image",
      expires_at: "2099-01-01T00:00:00Z",
    };
    render(
      <ComposerHarness
        attachments={[attachment]}
        imageInputBlocked="Selected model cannot accept images."
      />,
    );

    expect(screen.getByText("photo.png")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("cannot accept images");
    expect(screen.getByLabelText("Message Cortex")).toHaveAccessibleDescription(/Selected model cannot accept images\./);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("returns keyboard focus to the draft after removing an attachment", async () => {
    const user = userEvent.setup();
    const attachment: ChatAttachment = {
      attachment_id: "document-1", filename: "notes.md", mime_type: "text/markdown",
      size: 12, sha256: "b".repeat(64), kind: "document", expires_at: "2099-01-01T00:00:00Z",
    };
    const onRemoveAttachment = vi.fn();
    const { rerender } = render(<ComposerHarness attachments={[attachment]} onRemoveAttachment={onRemoveAttachment} />);

    screen.getByRole("button", { name: "Remove notes.md" }).focus();
    await user.keyboard("{Enter}");
    expect(onRemoveAttachment).toHaveBeenCalledWith("document-1");
    rerender(<ComposerHarness attachments={[]} onRemoveAttachment={onRemoveAttachment} />);

    await waitFor(() => expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveFocus());
    await user.type(screen.getByRole("textbox", { name: "Message Cortex" }), "Continue writing");
    expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveValue("Continue writing");
  });

  it("describes attachment errors from the draft and gives a disabled picker a visible state", () => {
    const { container } = render(<MessageComposer value="Draft" phase="ready" selectedModel="local-chat:7b" localModels={["local-chat:7b"]}
      attachmentError="This document is too large. Choose a smaller file."
      onValueChange={vi.fn()} onSubmit={vi.fn()} onSelectModel={vi.fn()} onStop={vi.fn()} />);

    expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveAccessibleDescription(/This document is too large\. Choose a smaller file\./);
    expect(screen.getByLabelText("Attach images or documents")).toBeDisabled();
    expect(container.querySelector(".composer-attach-control")).toHaveClass("composer-attach-control-disabled");
  });

  it("keeps optional context above a stable writing toolbar", () => {
    const attachment: ChatAttachment = {
      attachment_id: "document-1",
      filename: "notes.md",
      mime_type: "text/markdown",
      size: 12,
      sha256: "b".repeat(64),
      kind: "document",
      expires_at: "2099-01-01T00:00:00Z",
    };
    const { container } = render(<ComposerHarness attachments={[attachment]} />);

    expect(container.querySelector(".composer-attachments")).toBeInTheDocument();
    expect(container.querySelector(".composer-writing-area")).toBeInTheDocument();
    expect(container.querySelector(".composer-toolbar")).toBeInTheDocument();
    // The model control shows the model itself; it no longer carries a
    // separate "Model" kicker that repeated what the value already said.
    expect(screen.getByText("local-chat:7b")).toBeVisible();
    expect(screen.queryByText("Model")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
  });

  it("keeps keyboard instructions separate from live operational status", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ComposerHarness />);
    const hint = screen.getByText("Enter to send · Shift+Enter for a new line");
    expect(hint).not.toHaveAttribute("data-visible");
    expect(hint.closest('[role="status"]')).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveAccessibleDescription(/Enter to send/);

    await user.click(screen.getByRole("textbox", { name: "Message Cortex" }));
    expect(hint).toHaveAttribute("data-visible");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    rerender(<ComposerHarness phase="unavailable" />);
    expect(hint).not.toHaveAttribute("data-visible");
    expect(screen.getByRole("status")).toHaveTextContent("The local runtime is unavailable.");
    expect(screen.getByRole("status").closest(".composer-toolbar")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveAccessibleDescription("The local runtime is unavailable.");
  });

  it("keeps coding requests in the normal chat flow instead of exposing an editor", () => {
    render(<ComposerHarness />);

    expect(screen.getByRole("textbox", { name: "Message Cortex" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open code workspace" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Code workspace" })).not.toBeInTheDocument();
  });
  describe("local runtime status", () => {
    afterEach(() => useModelStore.setState({ llamacppStatus: null }));

    function renderWithRuntime(
      state: "idle" | "starting" | "ready" | "failed" | "stopping",
      extra: { last_error?: string | null; last_restart_reason?: string | null } = {},
    ) {
      useModelStore.setState({
        llamacppStatus: {
          state,
          binary_present: true,
          loaded_model: state === "ready" ? "gguf:demo.gguf" : null,
          active_backend: state === "ready" ? "vulkan" : null,
          last_error: extra.last_error ?? null,
          last_restart_reason: extra.last_restart_reason ?? null,
          models_directory: "",
        },
      });
      return render(
        <MessageComposer
          value=""
          phase="ready"
          selectedModel="gguf:demo.gguf"
          localModels={["gguf:demo.gguf"]}
          onValueChange={vi.fn()}
          onSubmit={vi.fn().mockResolvedValue(true)}
          onStop={vi.fn()}
          onSelectModel={vi.fn().mockResolvedValue(true)}
        />,
      );
    }

    it("keeps settled runtime states on the picker's dot instead of in toolbar text", () => {
      const { container } = renderWithRuntime("ready");

      expect(screen.queryByText(/^Loaded/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Selected local model: demo.gguf" })).toHaveAttribute("title", "Loaded · GPU");
      expect(container.querySelector(".model-picker-status-ready")).toBeInTheDocument();
    });

    it("spells out a runtime that is starting or has failed", () => {
      const { unmount } = renderWithRuntime("starting");
      expect(screen.getByText("Starting…")).toBeVisible();
      unmount();

      renderWithRuntime("failed", { last_error: "Vulkan device lost." });
      expect(screen.getByText("Failed to start")).toHaveAttribute("title", "Vulkan device lost.");
      expect(screen.getByRole("status")).toHaveTextContent("Vulkan device lost.");
      expect(screen.getByText("Failed to start").closest(".composer-toolbar")).toBeNull();
      expect(screen.getByRole("textbox", { name: "Message Cortex" })).toHaveAccessibleDescription(/Failed to start Vulkan device lost\./);
    });

    it("says a runtime that failed closed needs a restart instead of 'Not loaded yet'", () => {
      const message = "The local model runtime did not exit cleanly; restart Cortex before trying again.";
      const { container } = renderWithRuntime("stopping", { last_error: message });

      expect(screen.getByText("Needs restart")).toHaveAttribute("title", message);
      expect(screen.queryByText("Not loaded yet")).not.toBeInTheDocument();
      expect(container.querySelector(".model-picker-status-failed")).toBeInTheDocument();
    });

    it("shows an ordinary teardown as stopping, with the reason it is happening", () => {
      renderWithRuntime("stopping", { last_restart_reason: "the selected model changed" });

      expect(screen.getByText("Stopping…")).toHaveAttribute("title", "the selected model changed");
      expect(screen.queryByText("Needs restart")).not.toBeInTheDocument();
    });
  });
});
