import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ArrowRight, Bot, PanelLeft, Plus, Search, Settings, Trash2, X } from "lucide-react";
import type { ChatGroup, ChatSummary, CodeExecutionSourceResponse, ExecutionApprovalDecisionRequest, ExecutionTaskSummary, ModelResponse } from "../../../../contracts/cortex-api";
import { displayChatTitle } from "../../lib/chatTitle";
import { chatPath, parseAppRoute, useNavigate, usePathname } from "../../lib/navigation";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { AlertDialog, Dialog, DialogContent } from "../../shared/ui/Dialog";
import { InlineBoundary } from "../../app/ErrorBoundary";
import { ExecutionTaskTray, type ExecutionArtifactResult } from "./ExecutionTaskTray";
import { ChatLibrary } from "./ChatLibrary";
import { NavigationLink } from "./NavigationLink";

type Props = {
  chats: ChatSummary[];
  groups: ChatGroup[];
  activeChatId: string | null;
  modelConnection: ModelResponse["connection"];
  theme: "light" | "dark" | "system";
  onOpenSettings: () => void;
  onRenameChat: (id: string, title: string) => Promise<void | boolean>;
  onDeleteChat: (id: string) => Promise<void | boolean>;
  onCreateGroup: (name: string) => Promise<void | boolean>;
  onRenameGroup: (groupId: string, name: string) => Promise<void | boolean>;
  onDeleteGroup: (groupId: string) => Promise<void | boolean>;
  onToggleGroup: (groupId: string, collapsed: boolean) => void;
  onMoveChat: (threadId: string, groupId: string | null) => void;
  executionTasks?: ExecutionTaskSummary[];
  onCancelExecution?: (jobId: string) => Promise<void>;
  onDecideExecutionApproval?: (jobId: string, decision: ExecutionApprovalDecisionRequest["decision"]) => Promise<void>;
  onLoadCodeSource?: (jobId: string) => Promise<CodeExecutionSourceResponse>;
  onDownloadArtifact?: (artifact: ExecutionArtifactResult) => Promise<void>;
  children: ReactNode;
};

export function AppShell({
  chats,
  groups,
  activeChatId,
  modelConnection,
  theme,
  onOpenSettings,
  onRenameChat,
  onDeleteChat,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onToggleGroup,
  onMoveChat,
  executionTasks = [],
  onCancelExecution,
  onDecideExecutionApproval,
  onLoadCodeSource,
  onDownloadArtifact,
  children,
}: Props) {
  const navigate = useNavigate();
  const pathname = usePathname();
  const compact = useMediaQuery("(max-width: 760px)");
  const [sidebarVisible, setSidebarVisible] = useState(() => !isCompactWindow());
  const [renameTarget, setRenameTarget] = useState<ChatSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatSummary | null>(null);
  const [chatQuery, setChatQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const sidebarSlotRef = useRef<HTMLDivElement>(null);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  const newChatRef = useRef<HTMLButtonElement>(null);
  const chatDialogTriggerRef = useRef<HTMLElement | null>(null);
  const previousPathnameRef = useRef(pathname);

  const isSettings = parseAppRoute(pathname).kind === "settings";
  const isAgent = parseAppRoute(pathname).kind === "agent";
  const activeTitle = isAgent
    ? "Agent mode"
    : isSettings
      ? "Settings"
    : activeChatId
      ? displayChatTitle(chats.find((chat) => chat.id === activeChatId)?.title, "Cortex")
      : "New thread";

  const closeSidebarOnCompactLayout = () => {
    if (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 760px)").matches) {
      setSidebarVisible(false);
    }
  };

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const compactLayout = window.matchMedia("(max-width: 760px)");
    const closeForCompactLayout = (event: MediaQueryListEvent) => {
      // A resize must not hide the owner of an in-progress rename, group edit,
      // or navigation confirmation. Its dialog stays above the compact drawer.
      if (event.matches && !document.querySelector('[role="dialog"]:not(#thread-archive), [role="alertdialog"]')) {
        setSidebarVisible(false);
      }
    };
    compactLayout.addEventListener("change", closeForCompactLayout);
    return () => compactLayout.removeEventListener("change", closeForCompactLayout);
  }, []);

  // Listen for the router's *committed* navigation event, rather than
  // closing when a link is clicked. This callback runs in response to an
  // external event (not synchronously inside an effect), and only after the
  // Settings guard approves the route transition.
  useEffect(() => {
    const onCommittedNavigation = () => {
      const nextPathname = window.location.pathname;
      if (previousPathnameRef.current === nextPathname) return;
      previousPathnameRef.current = nextPathname;
      if (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 760px)").matches) {
        setSidebarVisible(false);
      }
    };
    window.addEventListener("cortex:navigation", onCommittedNavigation);
    return () => window.removeEventListener("cortex:navigation", onCommittedNavigation);
  }, []);

  const createChat = () => {
    if (pathname === "/chat/new") closeSidebarOnCompactLayout();
    else navigate("/chat/new");
  };

  const selectChat = (id: string) => {
    const destination = chatPath(id);
    if (pathname === destination) closeSidebarOnCompactLayout();
    else navigate(destination);
  };

  const chatDialogReturnFocus = () => {
    const trigger = chatDialogTriggerRef.current;
    return trigger?.isConnected && !trigger.closest("[inert]")
      ? trigger
      : sidebarVisible ? newChatRef.current : sidebarToggleRef.current;
  };

  const sidebarReturnFocus = () => {
    const focused = document.activeElement;
    // A responsive collapse finishes after its transition. Respect focus that
    // has already moved to the page, including a newly opened model picker.
    return !focused || focused === document.body || sidebarSlotRef.current?.contains(focused)
      ? sidebarToggleRef.current
      : false;
  };

  const shell = (
    <div className={`app-shell theme-${theme} ${sidebarVisible ? "" : "sidebar-collapsed"}`}>
      <header className="window-bar">
        <div className="window-bar-leading">
          <button
            ref={sidebarToggleRef}
            className="window-control sidebar-toggle"
            type="button"
            aria-label={sidebarVisible ? "Hide chat history" : "Show chat history"}
            aria-expanded={sidebarVisible}
            aria-controls="thread-archive"
            onClick={() => setSidebarVisible((visible) => !visible)}
          >
            <PanelLeft aria-hidden="true" size={17} />
          </button>
          <div className="window-title-group">
            <span className="window-kicker">Cortex</span>
            <h1 className="window-title">{activeTitle}</h1>
          </div>
        </div>
        <div className="window-actions">
          <NavigationLink to="/agent"
            className={"window-control" + (isAgent ? " window-control-active" : "")}
            aria-label="Agent mode" aria-current={isAgent ? "page" : undefined}
            title="Opt-in coding agent">
            <Bot aria-hidden="true" size={17} />
          </NavigationLink>
          <NavigationLink
            to="/settings"
            className={`window-control settings-control ${isSettings ? "window-control-active" : ""}`}
            aria-label="Settings"
            aria-current={isSettings ? "page" : undefined}
            title={modelConnection?.message ?? "Settings"}
            onClick={onOpenSettings}
          >
            <Settings aria-hidden="true" size={17} />
            <span className={`connection-indicator ${connectionIndicatorClass(modelConnection)}`} aria-hidden="true" />
          </NavigationLink>
        </div>
      </header>

      <div className="workspace-body">
        <div className="sidebar-slot" ref={sidebarSlotRef} />
        {/* Keep one library subtree through breakpoint changes, including any
            group editor draft. The portal's stable slot preserves flex order. */}
        <BaseDialog.Portal container={sidebarSlotRef} className="sidebar-portal" keepMounted>
          {compact && <BaseDialog.Backdrop className="sidebar-drawer-backdrop" />}
          <BaseDialog.Popup
            render={<aside />}
            id="thread-archive"
            className={`sidebar${compact ? " sidebar-drawer" : ""}`}
            role={compact && sidebarVisible ? "dialog" : "complementary"}
            aria-label="Chat history"
            aria-modal={compact && sidebarVisible ? true : undefined}
            aria-hidden={!sidebarVisible}
            inert={!sidebarVisible ? true : undefined}
            initialFocus={compact ? newChatRef : false}
            finalFocus={sidebarReturnFocus}
          >
            {compact && (
              <div className="archive-drawer-header">
                <BaseDialog.Title className="sr-only">Chat history</BaseDialog.Title>
                <BaseDialog.Close className="archive-close" aria-label="Close chat history">
                  <X aria-hidden="true" size={18} />
                </BaseDialog.Close>
              </div>
            )}
            <header className="archive-cover">
              <div className="archive-imprint"><img src="/cortex.svg" alt="" />Cortex</div>
              <h2>Thread <em>archive</em></h2>
            </header>
            <div className="archive-tools">
              <button ref={newChatRef} className="new-chat-button" type="button" onClick={createChat}>
                New thread
                <Plus aria-hidden="true" size={18} />
              </button>
              {(chats.length > 0 || chatQuery.length > 0) && (
                <div className="sidebar-search">
                  <Search aria-hidden="true" size={15} />
                  <input
                    ref={searchRef}
                    type="search"
                    placeholder="Search chats"
                    aria-label="Search chats by title"
                    value={chatQuery}
                    onChange={(event) => setChatQuery(event.target.value)}
                  />
                  {chatQuery && (
                    <button type="button" className="archive-clear-search" aria-label="Clear chat search" onClick={() => {
                      setChatQuery("");
                      searchRef.current?.focus();
                    }}>
                      <X aria-hidden="true" size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>
            <InlineBoundary scope="chat-library" label="The chat list">
              <ChatLibrary
                chats={chats}
                groups={groups}
                activeChatId={activeChatId}
                activeRowVisible={!isSettings && !isAgent}
                query={chatQuery}
                onSelectChat={selectChat}
                onRenameChat={(chat) => {
                  chatDialogTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                  setRenameTarget(chat);
                }}
                onDeleteChat={(chat) => {
                  chatDialogTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                  setDeleteTarget(chat);
                }}
                onCreateGroup={onCreateGroup}
                onRenameGroup={onRenameGroup}
                onDeleteGroup={onDeleteGroup}
                onToggleGroup={onToggleGroup}
                onMoveChat={onMoveChat}
              />
            </InlineBoundary>
            <footer className="archive-footer">
              <NavigationLink to="/agent" className="archive-workspace" aria-current={isAgent ? "page" : undefined}>
                <span className="archive-workspace-icon"><Bot aria-hidden="true" size={17} /></span>
                Agent mode
                <ArrowRight aria-hidden="true" size={15} />
              </NavigationLink>
            </footer>
            {renameTarget && <RenameDialog chat={renameTarget} onClose={() => setRenameTarget(null)} onSave={onRenameChat} returnFocus={chatDialogReturnFocus} />}
            {deleteTarget && <DeleteChatDialog chat={deleteTarget} onClose={() => setDeleteTarget(null)} returnFocus={chatDialogReturnFocus} onConfirm={async () => {
              const result = await onDeleteChat(deleteTarget.id);
              if (result !== false) setDeleteTarget(null);
              return result;
            }} />}
          </BaseDialog.Popup>
        </BaseDialog.Portal>

        <main className={`main-content ${isSettings ? "settings-content" : isAgent ? "workspace-content" : "chat-content"}`}>{children}</main>
      </div>

      <InlineBoundary scope="execution-tray" label="The background task list" floating>
        <ExecutionTaskTray
          tasks={executionTasks}
          onCancel={onCancelExecution}
          onDecideApproval={onDecideExecutionApproval}
          onLoadCodeSource={onLoadCodeSource}
          onDownloadArtifact={onDownloadArtifact}
        />
      </InlineBoundary>
    </div>
  );

  return (
    <BaseDialog.Root
      open={sidebarVisible}
      modal={compact}
      disablePointerDismissal={!compact}
      onOpenChange={(open, details) => {
        // On desktop this is persistent navigation, not an Escape-dismissable
        // overlay. Let the page's own shortcut see that key unchanged.
        if (!compact) {
          details.cancel();
          details.allowPropagation();
          return;
        }
        setSidebarVisible(open);
      }}
    >
      {shell}
    </BaseDialog.Root>
  );
}

/** No verdict yet (the inventory is still loading) is neither connected nor an error. */
function connectionIndicatorClass(connection: ModelResponse["connection"]): string {
  if (!connection) return "connection-pending";
  return connection.success ? "connection-connected" : "connection-error";
}

function isCompactWindow(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(max-width: 760px)").matches;
}

function RenameDialog({ chat, onClose, onSave, returnFocus }: { chat: ChatSummary; onClose: () => void; onSave: (id: string, title: string) => Promise<void | boolean>; returnFocus: () => HTMLElement | null }) {
  const [title, setTitle] = useState(displayChatTitle(chat.title));
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const result = await onSave(chat.id, title.trim());
      if (result !== false) onClose();
    } catch {
      // A rejected mutation is a failure too: preserve the dialog and input.
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent finalFocus={returnFocus}>
        <Dialog.Title>Rename chat</Dialog.Title>
        <form onSubmit={submit} className="stack-lg">
          <label className="field-label" htmlFor="rename-chat">Chat title
            <input id="rename-chat" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} disabled={busy} />
          </label>
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={!title.trim() || busy}>{busy ? "Saving…" : "Save title"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog.Root>
  );
}

/**
 * A plain confirmation, not a type-the-title gauntlet: the delete can be undone
 * for a few seconds afterwards (see `deleteChat` in App), so the friction a
 * production database deserves would be out of proportion to a chat.
 */
function DeleteChatDialog({ chat, onClose, onConfirm, returnFocus }: { chat: ChatSummary; onClose: () => void; onConfirm: () => Promise<void | boolean>; returnFocus: () => HTMLElement | null }) {
  const [busy, setBusy] = useState(false);
  const title = displayChatTitle(chat.title);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      // Preserve the dialog on failure; the workspace callback reports it.
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="dialog delete-dialog" finalFocus={returnFocus}>
        <div className="delete-dialog-heading">
          <div className="delete-dialog-icon" aria-hidden="true"><Trash2 size={18} /></div>
          <AlertDialog.Title>Delete this chat?</AlertDialog.Title>
        </div>
        <AlertDialog.Description className="delete-dialog-description">This removes the conversation and all of its messages. You can undo it for a few seconds afterwards.</AlertDialog.Description>
        <div className="delete-dialog-target"><span>Chat to delete</span><strong>{title}</strong></div>
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Keep chat</button>
          <button type="button" className="button button-danger" onClick={() => void confirm()} disabled={busy}>{busy ? "Deleting…" : "Delete chat"}</button>
        </div>
      </DialogContent>
    </AlertDialog.Root>
  );
}
