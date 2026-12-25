/** @jsxImportSource @opentui/solid */
import { For, Show } from "solid-js";
import { Plugin } from "@opencode/plugin/tui";
import type { ResolvedTheme } from "@opencode/theme/tui";

type Context = Plugin.Context;

export type Todo = { readonly text: string; readonly created: number };
// Keyed by directory; a global list can later live under its own key.
type TodoState = { lists: Record<string, Todo[]> };

export type TodoCommand =
  | { readonly kind: "help" }
  | { readonly kind: "add"; readonly text: string }
  | { readonly kind: "remove"; readonly number: number }
  | { readonly kind: "check"; readonly number: number };

export function parseTodoCommand(input: string | undefined): TodoCommand {
  const text = (input ?? "").trim();
  if (text === "" || text === "-help" || text === "--help") return { kind: "help" };
  const match = /^(-?)(\d+)$/.exec(text);
  if (!match) return { kind: "add", text };
  const number = Number(match[2]);
  return match[1] === "-" ? { kind: "remove", number } : { kind: "check", number };
}

export const DEFAULT_PROMPT = "What's the status of: {text}";

export function statusPrompt(template: string, number: number, todo: Todo): string {
  return template.replaceAll("{number}", String(number)).replaceAll("{text}", todo.text);
}

export function TodoSidebar(props: { theme: ResolvedTheme; todos: () => readonly Todo[] }) {
  return (
    <Show when={props.todos().length > 0}>
      <box flexDirection="column">
        <text fg={props.theme.text.base}>
          <b>TODO</b>
        </text>
        <For each={props.todos()}>
          {(todo, index) => (
            <text fg={props.theme.text.muted}>
              {index() + 1}. {todo.text}
            </text>
          )}
        </For>
      </box>
    </Show>
  );
}

function currentSessionID(ctx: Context): string | undefined {
  const route = ctx.ui.router.current();
  return route.type === "session" ? route.sessionID : undefined;
}

function directoryOf(ctx: Context, sessionID: string | undefined): string {
  const session = sessionID ? ctx.data.session.get(sessionID) : undefined;
  return session?.location.directory ?? (ctx.location ?? ctx.data.location.default()).directory;
}

export default Plugin.define({
  id: "opencode-todo",
  setup(ctx) {
    const prompt = typeof ctx.options.prompt === "string" ? ctx.options.prompt : DEFAULT_PROMPT;
    const [state, update] = ctx.storage.store<TodoState>("todos", { initial: { lists: {} } });
    const todosIn = (directory: string): readonly Todo[] => state.lists[directory] ?? [];
    const toast = (message: string, variant: "success" | "error" | "info" = "info") =>
      ctx.ui.toast.show({ title: "TODO", message, variant });

    ctx.ui.slot({
      append: "sidebar.content",
      render: (input) => (
        <TodoSidebar theme={ctx.theme} todos={() => todosIn(directoryOf(ctx, input.sessionID))} />
      ),
    });

    async function run(input: string | undefined): Promise<void> {
      const sessionID = currentSessionID(ctx);
      const directory = directoryOf(ctx, sessionID);
      const todos = todosIn(directory);
      const command = parseTodoCommand(input);
      const add = (text: string) =>
        update((draft) => {
          (draft.lists[directory] ??= []).push({ text, created: Date.now() });
        });

      if (command.kind === "help") {
        toast("Usage: /todo <text> adds, /todo N checks status (adds N if there is no #N), /todo -N removes");
        return;
      }
      if (command.kind === "add") {
        await add(command.text);
        return;
      }

      const todo = todos[command.number - 1];
      if (!todo && command.kind === "check") {
        await add(input!.trim());
        return;
      }
      if (!todo) {
        toast(`No TODO #${command.number}`, "error");
        return;
      }
      if (command.kind === "remove") {
        await update((draft) => {
          const list = draft.lists[directory]!;
          list.splice(command.number - 1, 1);
          if (list.length === 0) delete draft.lists[directory];
        });
        toast(`Removed: ${todo.text}`, "success");
        return;
      }

      if (!sessionID) {
        toast("Open a session to check a TODO", "error");
        return;
      }
      try {
        await ctx.client.session.prompt({ sessionID, text: statusPrompt(prompt, command.number, todo) });
      } catch (error) {
        toast(`Could not prompt the session: ${error instanceof Error ? error.message : String(error)}`, "error");
      }
    }

    ctx.keymap.layer(() => ({
      commands: [
        {
          id: "todo.run",
          title: "TODO: add <text>, check N, remove -N",
          group: "TODO",
          slash: { name: "todo", arguments: true },
          run,
        },
      ],
    }));
  },
});
