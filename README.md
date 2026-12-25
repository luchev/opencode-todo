# opencode-todo

Per-directory TODO list for the opencode TUI (v2). The list shows in the session sidebar.

| Command | Effect |
|---|---|
| `/todo <text>` | Add an item |
| `/todo N` | Ask the current session to check on item N and report its status; adds `N` as an item if there is no item N |
| `/todo -N` | Remove item N |
| `/todo`, `/todo --help` | Show usage |

Lists are keyed by the session's directory and persist across restarts.

## Install

Add to `~/.config/opencode/cli.json`:

```json
{ "plugins": [{ "package": "file:///path/to/opencode-todo" }] }
```

## Options

| Option | Default | Effect |
|---|---|---|
| `prompt` | `What's the status of: {text}` | Message `/todo N` sends. `{text}` and `{number}` are replaced. |

```json
{
  "package": "file:///path/to/opencode-todo",
  "options": {
    "prompt": "TODO #{number}: {text}\nTell me whether this is done, in progress or not started, with the evidence you checked, and what is left."
  }
}
```

## Develop

```sh
npm install
npm test
npm run typecheck
```
