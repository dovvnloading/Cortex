import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePageEscape } from "../../hooks/usePageEscape";
import { registerNavigationGuard } from "../../lib/navigation";
import { AlertDialog, DialogContent } from "../../shared/ui/Dialog";
import { AppShell } from "./AppShell";

function windowSize(initialCompact: boolean) {
  let compact = initialCompact;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    get matches() { return query === "(max-width: 760px)" && compact; },
    media: query,
    addEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
      if (query === "(max-width: 760px)") listeners.add(listener);
    },
    removeEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
  })));
  return (nextCompact: boolean) => {
    compact = nextCompact;
    act(() => listeners.forEach((listener) => listener({ matches: compact } as MediaQueryListEvent)));
  };
}

function renderShell(
  children: ReactNode = <button type="button">Background action</button>,
  groups: React.ComponentProps<typeof AppShell>["groups"] = [],
) {
  return render(
    <AppShell
      chats={[{ id: "chat-one", title: "Release planning", timestamp: "2026-01-01T00:00:00Z" }]}
      groups={groups}
      activeChatId={null}
      modelConnection={{ success: true, status: "connected", message: "Connected." }}
      theme="dark"
      onOpenSettings={vi.fn()}
      onRenameChat={vi.fn().mockResolvedValue(undefined)}
      onDeleteChat={vi.fn().mockResolvedValue(undefined)}
      onCreateGroup={vi.fn().mockResolvedValue(undefined)}
      onRenameGroup={vi.fn().mockResolvedValue(undefined)}
      onDeleteGroup={vi.fn().mockResolvedValue(undefined)}
      onToggleGroup={vi.fn()}
      onMoveChat={vi.fn()}
    >
      {children}
    </AppShell>,
  );
}

function GeneratingPage({ stop }: { stop: () => void }) {
  usePageEscape(stop, true);
  return <button type="button">Background action</button>;
}

/** A page-owned navigation confirmation, outside the drawer's DOM subtree. */
function GuardedPage() {
  const [confirming, setConfirming] = useState(false);
  const resolveRef = useRef<((allowed: boolean) => void) | null>(null);
  useEffect(() => registerNavigationGuard(() => new Promise<boolean>((resolve) => {
    resolveRef.current = resolve;
    setConfirming(true);
  })), []);
  const settle = (allowed: boolean) => {
    setConfirming(false);
    resolveRef.current?.(allowed);
    resolveRef.current = null;
  };
  return (
    <>
      <button type="button">Background action</button>
      <AlertDialog.Root open={confirming} onOpenChange={(open) => { if (!open) settle(false); }}>
        <DialogContent>
          <AlertDialog.Title>Leave unsaved settings?</AlertDialog.Title>
          <button type="button" onClick={() => settle(false)}>Keep editing</button>
          <button type="button" onClick={() => settle(true)}>Leave settings</button>
        </DialogContent>
      </AlertDialog.Root>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("compact chat navigation", () => {
  it("opens as a modal, focuses its first task, and restores focus on dismissal", async () => {
    windowSize(true);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Show chat history" });

    await user.click(trigger);

    const drawer = await screen.findByRole("dialog", { name: "Chat history" });
    await waitFor(() => expect(within(drawer).getByRole("button", { name: "New thread" })).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Background action" })).not.toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByRole("button", { name: "Background action" })).toBeVisible();
  });

  it("provides a close control inside the drawer", async () => {
    windowSize(true);
    renderShell();
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Show chat history" });
    await user.click(trigger);
    const drawer = await screen.findByRole("dialog", { name: "Chat history" });

    await user.click(within(drawer).getByRole("button", { name: "Close chat history" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("gives Escape to the drawer without stopping the response behind it", async () => {
    windowSize(true);
    const stop = vi.fn();
    renderShell(<GeneratingPage stop={stop} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show chat history" }));
    await screen.findByRole("dialog", { name: "Chat history" });

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
    expect(stop).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("leaves the page Escape shortcut unchanged beside the desktop library", async () => {
    windowSize(false);
    const stop = vi.fn();
    renderShell(<GeneratingPage stop={stop} />);
    const user = userEvent.setup();
    const newThread = screen.getByRole("button", { name: "New thread" });
    newThread.focus();

    await user.keyboard("{Escape}");

    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("complementary", { name: "Chat history" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes a Move menu before the drawer and leaves the background response running", async () => {
    windowSize(true);
    const stop = vi.fn();
    renderShell(<GeneratingPage stop={stop} />, [
      { id: "research", name: "Research", timestamp: "2026-01-01T00:00:00Z" },
    ]);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show chat history" }));
    const move = screen.getByRole("button", { name: "Move Release planning to a group" });
    await user.click(move);
    expect(screen.getByRole("menu")).toBeVisible();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeVisible();
    expect(move).toHaveFocus();
    expect(stop).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
    expect(stop).not.toHaveBeenCalled();
  });

  it("closes a nested rename first and returns to the open drawer", async () => {
    windowSize(true);
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show chat history" }));
    const rename = await screen.findByRole("button", { name: "Rename Release planning" });
    await user.click(rename);
    const dialog = await screen.findByRole("dialog", { name: "Rename chat" });

    await user.keyboard("{Escape}");

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeVisible();
    await waitFor(() => expect(rename).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
  });

  it("keeps the drawer open after a cancelled page guard and closes after approved navigation", async () => {
    windowSize(true);
    window.history.replaceState({}, "", "/settings");
    renderShell(<GuardedPage />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show chat history" }));
    const newThread = await screen.findByRole("button", { name: "New thread" });
    await user.click(newThread);
    const confirmation = await screen.findByRole("alertdialog", { name: "Leave unsaved settings?" });

    await user.keyboard("{Escape}");

    await waitFor(() => expect(confirmation).not.toBeInTheDocument());
    expect(window.location.pathname).toBe("/settings");
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeVisible();
    await waitFor(() => expect(newThread).toHaveFocus());
    await user.click(newThread);
    await screen.findByRole("alertdialog", { name: "Leave unsaved settings?" });
    await user.click(screen.getByRole("button", { name: "Leave settings" }));

    await waitFor(() => expect(window.location.pathname).toBe("/chat/new"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chat history" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Show chat history" })).toHaveFocus());
  });

  it("preserves a group editor and its draft across a compact breakpoint", async () => {
    const resize = windowSize(false);
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "New group" }));
    const field = await screen.findByRole("textbox", { name: "Group name" });
    await user.type(field, "Quarterly research");

    resize(true);

    expect(screen.getByRole("textbox", { name: "Group name" })).toBe(field);
    expect(field).toHaveValue("Quarterly research");
    expect(field).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "New group" })).toHaveFocus());
  });

  it("preserves page focus when the library collapses at the compact breakpoint", async () => {
    const resize = windowSize(false);
    renderShell();
    const pageAction = screen.getByRole("button", { name: "Background action" });
    pageAction.focus();

    resize(true);

    await waitFor(() => expect(document.getElementById("thread-archive")).toHaveAttribute("hidden"));
    expect(pageAction).toHaveFocus();
  });
});
