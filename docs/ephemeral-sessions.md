# Ephemeral sessions

Use an ephemeral session for a review or short conversation that should stay
out of Codex history. Each `session/new` chooses independently. An ordinary
session and an ephemeral one can share the same ACP connection.

## Check support

Before relying on this extension, check the `initialize` response for the
following object. Older adapters may ignore the request metadata and save
the conversation.

| Protocol | Session capability |
| --- | --- |
| ACP v1 | `agentCapabilities.sessionCapabilities._meta.ephemeral` |
| ACP v2 | `capabilities.session._meta.ephemeral` |

An empty object (`{}`) means the adapter supports the option. The client
doesn't need to declare a capability.

## Start a session

Set `_meta.codex.ephemeral` to the boolean `true` in the `session/new` params.
The same request works on both versions.

```json
{
  "cwd": "/work/project",
  "mcpServers": [],
  "_meta": { "codex": { "ephemeral": true } }
}
```

Omitting the flag, setting it to `false` or `null`, or sending any other value
such as the string `"true"` keeps normal persistence. Other metadata and
[session options](session-options.md) still apply.

On success the response has the usual `session/new` shape. Use the returned
`sessionId` for every `session/prompt` in the conversation. If Codex returns a
persistent thread for an explicit opt-in, the adapter unsubscribes and fails
`session/new` with `-32600` (Invalid request). It never retries with persistence.

## Fork an ephemeral session

Check `agentCapabilities.sessionCapabilities.fork._meta.ephemeral` (`{}` when
supported). Send `session/fork` with the normal whole-session request plus
`_meta.codex.ephemeral: true` (or `_meta.ephemeral: true`). Codex forks the
source thread with `ephemeral: true`, so the new thread inherits the source's
context without a persisted rollout or a `session/list` row. If Codex returns a
persistent thread for the opt-in, the adapter closes it and fails `session/fork`
with `-32600`.

Ephemeral forks follow the same lifetime rules: no cursors, `session/fork` and
`session/set_title` fail with `-32600` for the fork, and closing it detaches the
adapter. A `cursorId` or AIR fork point is resolved to `lastTurnId` and passed
to `thread/fork` with `ephemeral`.

## Lifetime and history

Codex keeps context between prompts in memory. It writes no session transcript
under `$CODEX_HOME/sessions`, and the session stays out of `session/list`.
The first prompt with text supplies a display title without a separate model
call. A live ephemeral session has no [cursors](session-cursors.md).
`session/fork` and `session/set_title` fail with `-32600` for that session.

Use `session/close` when done. Closing detaches the adapter. Codex may keep
the thread in memory until it unloads it. Once the thread is gone,
`session/resume` and ACP v1 `session/load` return `-32002` (Resource not found).

This option controls Codex session history only. The client, model provider,
and diagnostic logs may retain data. Files written by tools remain on disk.
