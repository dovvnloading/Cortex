import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChatGroup, ChatSummary } from "../../../../contracts/cortex-api";
import { ChatLibrary } from "./ChatLibrary";
import { abandonGroupCreate, beginGroupCreate, readPendingGroupCreate } from "../../lib/pendingGroupCreate";

const chat = (id: string, title: string, groupId: string | null = null): ChatSummary => ({
  id,
  title,
  timestamp: "2026-01-01T00:00:00Z",
  group_id: groupId,
});

const group = (id: string, name: string, collapsed = false): ChatGroup => ({
  id,
  name,
  position: 0,
  collapsed,
  timestamp: "2026-01-01T00:00:00Z",
});

function renderLibrary(overrides: Partial<React.ComponentProps<typeof ChatLibrary>> = {}) {
  const props: React.ComponentProps<typeof ChatLibrary> = {
    chats: [],
    groups: [],
    activeChatId: null,
    activeRowVisible: true,
    query: "",
    onSelectChat: vi.fn(),
    onRenameChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onCreateGroup: vi.fn<(name: string) => Promise<void>>().mockResolvedValue(),
    onRenameGroup: vi.fn<(id: string, name: string) => Promise<void>>().mockResolvedValue(),
    onDeleteGroup: vi.fn<(id: string) => Promise<void>>().mockResolvedValue(),
    onToggleGroup: vi.fn(),
    onMoveChat: vi.fn(),
    ...overrides,
  };
  return { ...render(<ChatLibrary {...props} />), props };
}

describe("ChatLibrary", () => {
  it("keeps the title as the row name and exposes its separate date as a description", () => {
    const date = new Date(2026, 5, 1, 12);
    const title = "Investigating memory pressure during multi-gigabyte CSV imports on Windows";
    renderLibrary({ chats: [
      { ...chat("dated", title), timestamp: date.toISOString() },
      { ...chat("undated", "Imported without a date"), timestamp: "not recorded" },
    ] });

    const select = screen.getByRole("button", { name: title });
    const time = screen.getByRole("time");
    expect(select).toHaveAccessibleDescription(new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date));
    expect(select).toHaveAttribute("aria-describedby", time.id);
    expect(select).not.toContainElement(time);
    expect(screen.getByRole("button", { name: "Imported without a date" })).not.toHaveAttribute("aria-describedby");
  });

  it("keeps the explicit row actions independent from selecting the thread", async () => {
    const user = userEvent.setup();
    const saved = chat("c1", "Reading large CSV exports", "g1");
    const { props } = renderLibrary({ chats: [saved], groups: [group("g1", "Research")] });
    const actions = screen.getByRole("group", { name: "Actions for Reading large CSV exports" });

    expect(within(actions).getByRole("button", { name: "Move Reading large CSV exports to a group" })).toBeEnabled();
    await user.click(within(actions).getByRole("button", { name: "Rename Reading large CSV exports" }));
    expect(props.onRenameChat).toHaveBeenCalledWith(saved);
    await user.click(within(actions).getByRole("button", { name: "Delete Reading large CSV exports" }));
    expect(props.onDeleteChat).toHaveBeenCalledWith(saved);
    expect(props.onSelectChat).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Reading large CSV exports" }));
    expect(props.onSelectChat).toHaveBeenCalledWith("c1");
  });

  it("orders local calendar months newest first, preserving row order and undated threads", () => {
    const june = new Date(2026, 5, 1, 0, 1);
    const earlierYear = new Date(2025, 5, 10, 12);
    const laterInJune = new Date(2026, 5, 25, 12);
    const month = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
    renderLibrary({
      groups: [group("g1", "Research")],
      chats: [
        { ...chat("old", "Earlier year", "missing-group"), timestamp: earlierYear.toISOString() },
        { ...chat("bad", "Imported chat"), timestamp: "not recorded" },
        { ...chat("first", "First in June"), timestamp: june.toISOString() },
        { ...chat("second", "Second in June"), timestamp: laterInJune.toISOString() },
        { ...chat("filed", "Filed chat", "g1"), timestamp: june.toISOString() },
        { ...chat("missing", "Missing date"), timestamp: "" },
      ],
    });

    const headings = screen.getAllByRole("heading", { level: 4 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      month.format(june), month.format(earlierYear), "Date unavailable",
    ]);
    const visibleTitles = (heading: HTMLElement) => within(heading.closest("section")!)
      .getAllByRole("button").filter((button) => button.classList.contains("chat-row-select")).map((button) => button.textContent);
    expect(visibleTitles(headings[0])).toEqual(["First in June", "Second in June"]);
    expect(visibleTitles(headings[1])).toEqual(["Earlier year"]);
    expect(visibleTitles(headings[2])).toEqual(["Imported chat", "Missing date"]);
    expect(within(headings[2].closest("section")!).queryByRole("time")).not.toBeInTheDocument();
    const filed = screen.getByRole("button", { name: "Filed chat" });
    expect(filed.compareDocumentPosition(headings[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const date = within(filed.closest("section")!).getByRole("time");
    expect(date).toHaveAttribute("datetime", june.toISOString());
    expect(date).toHaveTextContent(new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(june));
  });

  it("counts matching chats across groups and omits month sections during search", () => {
    const view = renderLibrary({
      groups: [group("g1", "Research", true)],
      chats: [chat("one", "Plan for May", "g1"), chat("two", "Plan for June"), chat("three", "Notes")],
    });
    expect(screen.getByRole("status")).toHaveTextContent("3 threads");
    view.rerender(<ChatLibrary {...view.props} query="plan" />);
    expect(screen.getByRole("heading", { name: "Search results" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("2 results");
    expect(screen.queryByRole("heading", { level: 4 })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Plan for May" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Plan for June" })).toBeVisible();
    view.rerender(<ChatLibrary {...view.props} query="may" />);
    expect(screen.getByRole("status")).toHaveTextContent(/^1 result$/);
    view.rerender(<ChatLibrary {...view.props} query="nothing" />);
    expect(screen.getByRole("status")).toHaveTextContent("0 results");
  });

  it("offers the unconfirmed group's name, and an explicit way to abandon it (#695)", async () => {
    const user = userEvent.setup();
    beginGroupCreate("Lost folder");
    const onCreateGroup = vi.fn().mockResolvedValue(true);
    renderLibrary({ onCreateGroup });

    await user.click(screen.getByRole("button", { name: "New group" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Group name")).toHaveValue("Lost folder");
    expect(within(dialog).getByText(/was not confirmed, so it may already exist/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Abandon/ }));
    expect(readPendingGroupCreate()).toBeNull();
    expect(within(dialog).getByLabelText("Group name")).toHaveValue("");
    // A different group can be created now.
    expect(() => beginGroupCreate("Another folder")).not.toThrow();
    abandonGroupCreate();
  });

  it("files chats under their group and leaves the rest ungrouped", () => {
    renderLibrary({
      groups: [group("g1", "Research")],
      chats: [chat("c1", "Vector stores", "g1"), chat("c2", "Loose thread")],
    });

    const section = screen.getByRole("button", { name: "Collapse Research" }).closest("section")!;
    expect(within(section).getByRole("button", { name: "Vector stores" })).toBeVisible();
    expect(within(section).queryByRole("button", { name: "Loose thread" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Loose thread" })).toBeVisible();
  });

  it("hides a collapsed group's chats and reports the toggle", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({
      groups: [group("g1", "Research", true)],
      chats: [chat("c1", "Vector stores", "g1")],
    });

    expect(screen.queryByRole("button", { name: "Vector stores" })).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Expand Research" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(props.onToggleGroup).toHaveBeenCalledWith("g1", false);
  });

  it("keeps the count visible so a collapsed group still shows its size", () => {
    renderLibrary({
      groups: [group("g1", "Research", true)],
      chats: [chat("c1", "One", "g1"), chat("c2", "Two", "g1")],
    });

    expect(within(screen.getByRole("button", { name: "Expand Research" })).getByText("2")).toBeVisible();
  });

  it("force-expands a collapsed group while searching so matches stay reachable", () => {
    renderLibrary({
      groups: [group("g1", "Research", true)],
      chats: [chat("c1", "Vector stores", "g1")],
      query: "vector",
    });

    // Collapsing must never hide the very result the user searched for.
    expect(screen.getByRole("button", { name: "Vector stores" })).toBeVisible();
  });

  it("prevents invisible collapse preference writes while search forces groups open", async () => {
    const user = userEvent.setup();
    const groups = [group("g1", "Research", false)];
    const chats = [chat("c1", "Vector stores", "g1")];
    const view = renderLibrary({ groups, chats, query: "vector" });
    const toggle = screen.getByRole("button", { name: "Research is expanded for search" });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("title", expect.stringContaining("Clear the search"));
    await user.click(toggle);
    expect(view.props.onToggleGroup).not.toHaveBeenCalled();

    view.rerender(<ChatLibrary {...view.props} query="" />);
    expect(screen.getByRole("button", { name: "Collapse Research" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Vector stores" })).toBeVisible();
  });

  it("shows matches in previously collapsed groups without changing their saved collapsed state", () => {
    const groups = [group("g1", "Research", true)];
    const chats = [chat("c1", "Vector stores", "g1")];
    const view = renderLibrary({ groups, chats, query: "vector" });
    expect(screen.getByRole("button", { name: "Research is expanded for search" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Vector stores" })).toBeVisible();
    view.rerender(<ChatLibrary {...view.props} query="" />);
    expect(screen.getByRole("button", { name: "Expand Research" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Vector stores" })).not.toBeInTheDocument();
    expect(view.props.onToggleGroup).not.toHaveBeenCalled();
  });

  it("drops groups with no match from the search results", () => {
    renderLibrary({
      groups: [group("g1", "Research"), group("g2", "Empty")],
      chats: [chat("c1", "Vector stores", "g1")],
      query: "vector",
    });

    expect(screen.getByRole("button", { name: "Research is expanded for search" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Collapse Empty|Expand Empty/ })).not.toBeInTheDocument();
  });

  it("reports no matches without claiming the library is empty", () => {
    renderLibrary({ chats: [chat("c1", "Vector stores")], query: "zzz" });
    expect(screen.getByText("No chats match your search.")).toBeVisible();
  });

  it("reports no matches when existing groups contain no matching chats", () => {
    renderLibrary({
      groups: [group("g1", "Research")],
      chats: [chat("c1", "Vector stores", "g1")],
      query: "zzz",
    });

    expect(screen.getByText("No chats match your search.")).toBeVisible();
  });

  it("moves a chat into a group and back out again", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({
      groups: [group("g1", "Research")],
      chats: [chat("c1", "Loose thread")],
    });

    await user.click(screen.getByRole("button", { name: "Move Loose thread to a group" }));
    await user.click(screen.getByRole("menuitem", { name: "Research" }));
    expect(props.onMoveChat).toHaveBeenCalledWith("c1", "g1");
  });

  it("provides composite-menu keyboard navigation and restores focus on escape", async () => {
    const user = userEvent.setup();
    renderLibrary({
      groups: [group("g1", "Research"), group("g2", "Work")],
      chats: [chat("c1", "Loose thread")],
    });

    const trigger = screen.getByRole("button", { name: "Move Loose thread to a group" });
    await user.click(trigger);
    const research = screen.getByRole("menuitem", { name: "Research" });
    const work = screen.getByRole("menuitem", { name: "Work" });
    expect(research).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(work).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(research).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(work).toHaveFocus();
    await user.keyboard("{Home}");
    expect(research).toHaveFocus();
    await user.keyboard("{End}");
    expect(work).toHaveFocus();

    await user.keyboard("r");
    expect(research).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("opens at the correct edge when using arrow keys on the trigger", async () => {
    const user = userEvent.setup();
    renderLibrary({
      groups: [group("g1", "Research"), group("g2", "Work")],
      chats: [chat("c1", "Loose thread")],
    });

    const trigger = screen.getByRole("button", { name: "Move Loose thread to a group" });
    trigger.focus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Work" })).toHaveFocus();
  });

  it("skips the current disabled group and exits the menu with Tab", async () => {
    const user = userEvent.setup();
    renderLibrary({
      groups: [group("g1", "Research"), group("g2", "Work"), group("g3", "Writing")],
      chats: [chat("c1", "Vector stores", "g1")],
    });

    const trigger = screen.getByRole("button", { name: "Move Vector stores to a group" });
    await user.click(trigger);
    const research = screen.getByRole("menuitem", { name: "Research" });
    const work = screen.getByRole("menuitem", { name: "Work" });
    const writing = screen.getByRole("menuitem", { name: "Writing" });
    const remove = screen.getByRole("menuitem", { name: "Remove from group" });
    expect(research).toBeDisabled();
    expect(work).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(writing).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(remove).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(work).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(remove).toHaveFocus();

    await user.keyboard("{Tab}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename Vector stores" })).toHaveFocus();

    await user.click(trigger);
    const reopenedWork = screen.getByRole("menuitem", { name: "Work" });
    expect(reopenedWork).toHaveFocus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("offers removal only for a chat that is actually in a group", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({
      groups: [group("g1", "Research")],
      chats: [chat("c1", "Vector stores", "g1")],
    });

    await user.click(screen.getByRole("button", { name: "Move Vector stores to a group" }));
    // Its current group is not a move target.
    expect(screen.getByRole("menuitem", { name: "Research" })).toBeDisabled();

    await user.click(screen.getByRole("menuitem", { name: "Remove from group" }));
    expect(props.onMoveChat).toHaveBeenCalledWith("c1", null);
  });

  it("does not offer a move control when no group exists yet", () => {
    renderLibrary({ chats: [chat("c1", "Loose thread")] });
    expect(screen.queryByRole("button", { name: /Move .* to a group/ })).not.toBeInTheDocument();
  });

  it("creates a group from the library header", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary();

    await user.click(screen.getByRole("button", { name: "New group" }));
    await user.type(screen.getByLabelText("Group name"), "Research");
    await user.click(screen.getByRole("button", { name: "Create group" }));

    expect(props.onCreateGroup).toHaveBeenCalledWith("Research");
  });

  it("keeps the create-group dialog and input when creation fails", async () => {
    const user = userEvent.setup();
    const onCreateGroup = vi.fn<(name: string) => Promise<boolean>>().mockResolvedValue(false);
    renderLibrary({ onCreateGroup });

    await user.click(screen.getByRole("button", { name: "New group" }));
    const field = screen.getByLabelText("Group name");
    await user.type(field, "Research");
    await user.click(screen.getByRole("button", { name: "Create group" }));

    expect(onCreateGroup).toHaveBeenCalledWith("Research");
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(field).toHaveValue("Research");
  });

  it("explains that deleting a group keeps its chats, and confirms without a gauntlet", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({
      groups: [group("g1", "Research")],
      chats: [chat("c1", "Vector stores", "g1"), chat("c2", "Embeddings", "g1")],
    });

    await user.click(screen.getByRole("button", { name: "Delete group Research" }));
    // The copy has to state the stakes plainly: this is filing, not data loss.
    expect(screen.getByText(/2 chats in “Research” will move back/)).toBeVisible();
    expect(screen.getByText(/Nothing is deleted/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Delete group" }));
    expect(props.onDeleteGroup).toHaveBeenCalledWith("g1");
  });

  it("reports every group member in Delete confirmation even when search shows one match", async () => {
    const user = userEvent.setup();
    const groups = [group("g1", "Research")];
    const chats = [
      chat("c1", "Vector stores", "g1"),
      chat("c2", "Embedding notes", "g1"),
      chat("c3", "Document search", "g1"),
      chat("c4", "Loose thread"),
    ];
    const view = renderLibrary({ groups, chats, query: "vector" });
    expect(screen.getByRole("button", { name: "Vector stores" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Embedding notes" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete group Research" }));
    expect(screen.getByText(/3 chats in “Research” will move back/)).toBeVisible();
    expect(screen.queryByText(/1 chat in “Research”/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete group" }));
    expect(view.props.onDeleteGroup).toHaveBeenCalledWith("g1");
  });

  it("renames a group from its row", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({ groups: [group("g1", "Research")] });

    await user.click(screen.getByRole("button", { name: "Rename group Research" }));
    const field = screen.getByLabelText("Group name");
    await user.clear(field);
    await user.type(field, "Deep Research");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(props.onRenameGroup).toHaveBeenCalledWith("g1", "Deep Research");
  });

  it("keeps the group rename dialog and input when renaming fails", async () => {
    const user = userEvent.setup();
    const onRenameGroup = vi.fn<(id: string, name: string) => Promise<boolean>>().mockResolvedValue(false);
    renderLibrary({ groups: [group("g1", "Research")], onRenameGroup });

    await user.click(screen.getByRole("button", { name: "Rename group Research" }));
    const field = screen.getByLabelText("Group name");
    await user.clear(field);
    await user.type(field, "Deep Research");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(onRenameGroup).toHaveBeenCalledWith("g1", "Deep Research");
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(field).toHaveValue("Deep Research");
  });

  it("keeps the group delete dialog open when deletion fails", async () => {
    const user = userEvent.setup();
    const onDeleteGroup = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(false);
    renderLibrary({ groups: [group("g1", "Research")], onDeleteGroup });

    await user.click(screen.getByRole("button", { name: "Delete group Research" }));
    await user.click(screen.getByRole("button", { name: "Delete group" }));

    expect(onDeleteGroup).toHaveBeenCalledWith("g1");
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("marks only the active chat, and not while another route is showing", () => {
    const { unmount } = renderLibrary({
      chats: [chat("c1", "Vector stores")],
      activeChatId: "c1",
      activeRowVisible: true,
    });
    expect(screen.getByRole("button", { name: "Vector stores" })).toHaveAttribute("aria-current", "page");
    unmount();

    renderLibrary({ chats: [chat("c1", "Vector stores")], activeChatId: "c1", activeRowVisible: false });
    expect(screen.getByRole("button", { name: "Vector stores" })).not.toHaveAttribute("aria-current");
  });

  it("shows an empty group as empty rather than omitting it", () => {
    renderLibrary({ groups: [group("g1", "Research")] });
    expect(screen.getByRole("button", { name: "Collapse Research" })).toBeVisible();
    expect(screen.getByText("Empty — move a chat here.")).toBeVisible();
  });
});
