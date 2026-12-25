/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test";
import { testRender } from "@opentui/solid";
import { createStore, produce } from "solid-js/store";
import plugin, { TodoSidebar, parseTodoCommand, type Todo } from "../tui.tsx";

type Command = { id: string; slash?: { name: string; arguments?: true }; run: (input?: string) => Promise<void> };

const leaf = { base: "#ffffff" };
const theme = { text: { base: "#ffffff", muted: "#888888", feedback: { info: leaf } } } as never;

function fakeContext(
  route: { type: string; sessionID?: string } = { type: "session", sessionID: "ses_1" },
  options: Record<string, unknown> = {},
) {
  const layers: Array<() => { commands: Command[] }> = [];
  const toasts: { variant?: string; message: string }[] = [];
  const prompts: { sessionID: string; text: string }[] = [];
  const slots: { append?: string }[] = [];
  const [store, setStore] = createStore<{ lists: Record<string, Todo[]> }>({ lists: {} });
  const ctx = {
    options,
    theme,
    location: { directory: "/home" },
    client: { session: { prompt: async (input: { sessionID: string; text: string }) => prompts.push(input) } },
    data: {
      session: { get: (id: string) => (id === "ses_1" ? { location: { directory: "/repo" } } : undefined) },
      location: { default: () => ({ directory: "/home" }) },
    },
    storage: {
      store: () => [store, async (mutation: (draft: { lists: Record<string, Todo[]> }) => void) => setStore(produce(mutation))],
    },
    keymap: { layer: (factory: () => { commands: Command[] }) => layers.push(factory) },
    ui: {
      slot: (claim: { append?: string }) => slots.push(claim),
      toast: { show: (t: { variant?: string; message: string }) => toasts.push(t) },
      router: { current: () => route },
    },
  };
  plugin.setup(ctx as never);
  const command = layers[0]().commands[0];
  return { store, toasts, prompts, slots, command };
}

describe("parseTodoCommand", () => {
  test.each([
    [undefined, { kind: "help" }],
    ["   ", { kind: "help" }],
    ["-help", { kind: "help" }],
    [" --help ", { kind: "help" }],
    ["fix the build", { kind: "add", text: "fix the build" }],
    ["  2024 roadmap ", { kind: "add", text: "2024 roadmap" }],
    ["1", { kind: "check", number: 1 }],
    [" 12 ", { kind: "check", number: 12 }],
    ["-3", { kind: "remove", number: 3 }],
    ["- 3", { kind: "add", text: "- 3" }],
  ] as const)("%p", (input, expected) => {
    expect(parseTodoCommand(input)).toEqual(expected);
  });
});

describe("plugin", () => {
  test("registers the /todo slash command and a sidebar slot", () => {
    const { command, slots } = fakeContext();
    expect(command.slash).toEqual({ name: "todo", arguments: true });
    expect(slots.map((s) => s.append)).toEqual(["sidebar.content"]);
  });

  test("adds to the current session's directory", async () => {
    const { command, store, toasts } = fakeContext();
    await command.run("first");
    await command.run("second");
    expect(store.lists["/repo"]!.map((t) => t.text)).toEqual(["first", "second"]);
    expect(toasts).toEqual([]);
  });

  test("falls back to the TUI location outside a session", async () => {
    const { command, store } = fakeContext({ type: "home" });
    await command.run("home task");
    expect(store.lists["/home"]!.map((t) => t.text)).toEqual(["home task"]);
  });

  test("-N removes item N and drops an emptied list", async () => {
    const { command, store } = fakeContext();
    await command.run("a");
    await command.run("b");
    await command.run("-1");
    expect(store.lists["/repo"]!.map((t) => t.text)).toEqual(["b"]);
    await command.run("-1");
    expect(store.lists["/repo"]).toBeUndefined();
  });

  test("N prompts the current session about item N", async () => {
    const { command, prompts } = fakeContext();
    await command.run("ship it");
    await command.run("1");
    expect(prompts).toEqual([{ sessionID: "ses_1", text: "What's the status of: ship it" }]);
  });

  test("the prompt option overrides the default and fills placeholders", async () => {
    const { command, prompts } = fakeContext(undefined, { prompt: "Check #{number} ({text}), then {text} again" });
    await command.run("ship it");
    await command.run("1");
    expect(prompts.map((p) => p.text)).toEqual(["Check #1 (ship it), then ship it again"]);
  });

  test("N with no item N adds N as text", async () => {
    const { command, store, prompts, toasts } = fakeContext();
    await command.run(" 007 ");
    await command.run("1");
    expect(store.lists["/repo"]!.map((t) => t.text)).toEqual(["007"]);
    expect(prompts.map((p) => p.text)).toEqual(["What's the status of: 007"]);
    expect(toasts).toEqual([]);
  });

  test("removing an unknown number and checking without a session are errors", async () => {
    const inSession = fakeContext();
    await inSession.command.run("-5");
    expect(inSession.toasts.map((t) => [t.variant, t.message])).toEqual([["error", "No TODO #5"]]);

    const home = fakeContext({ type: "home" });
    await home.command.run("task");
    await home.command.run("1");
    expect(home.prompts).toEqual([]);
    expect(home.toasts.at(-1)).toMatchObject({ variant: "error", message: "Open a session to check a TODO" });
  });
});

describe("TodoSidebar", () => {
  test("renders numbered items", async () => {
    const todos = [
      { text: "write tests", created: 0 },
      { text: "ship", created: 0 },
    ];
    const t = await testRender(() => <TodoSidebar theme={theme} todos={() => todos} />, { width: 30, height: 4 });
    await t.renderOnce();
    expect(t.captureCharFrame()).toContain("TODO");
    expect(t.captureCharFrame()).toContain("1. write tests");
    expect(t.captureCharFrame()).toContain("2. ship");
  });

  test("renders nothing when empty", async () => {
    const t = await testRender(() => <TodoSidebar theme={theme} todos={() => []} />, { width: 30, height: 2 });
    await t.renderOnce();
    expect(t.captureCharFrame().trim()).toBe("");
  });
});
