import {describe, expect, it, onTestFinished, vi} from "vitest";
import {codexResponse, connectSession, createThread, cursorUpdates, cwd, runTurn, sessionId, sessionUpdates} from "./v2-prompt-harness";

describe("Ephemeral sessions", () => {
    it.each([1, 2] as const)("keeps a prompt preview without saved titles or fork cursors on ACP v%s", async version => {
        const client = await connectSession(version, {openSession: false, v1ClientCapabilities: {session: {cursors: {}}}});
        onTestFinished(() => client.connection.close());
        const start = vi.spyOn(client.appServer, "threadStart");
        const instructions = "Follow the project rules.";
        await expect(client.request("session/new", {cwd, mcpServers: [], _meta: {
            codex: {ephemeral: true}, jetbrains: {air: {customInstructions: instructions}},
        }})).resolves.toMatchObject({sessionId});

        await runTurn(client, "turn-1");
        await runTurn(client, "turn-2");
        const titles = sessionUpdates(client).flatMap(update => update.sessionUpdate === "session_info_update" ? [update.title] : []);
        expect(titles).toEqual(["Prompt 1"]);
        expect(cursorUpdates(client)).toEqual([]);
        expect(start).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            ephemeral: true, developerInstructions: instructions,
        }));
        await expect(client.request("session/set_title", {sessionId, title: "Saved title"})).rejects.toMatchObject({code: -32600});
        await expect(client.request("session/fork", {sessionId, cwd, mcpServers: []})).rejects.toMatchObject({code: -32600});
    });

    it.each([
        undefined, null, {codex: null},
        {codex: {ephemeral: false}}, {codex: {ephemeral: null}}, {codex: {ephemeral: "true"}},
    ])("keeps normal persistence for _meta %j", async _meta => {
        const client = await connectSession(1, {openSession: false});
        onTestFinished(() => client.connection.close());
        const start = vi.spyOn(client.appServer, "threadStart");
        await client.request("session/new", {cwd, mcpServers: [], _meta});
        expect(start.mock.calls[0]![0]).not.toHaveProperty("ephemeral");
    });

    it.each([1, 2] as const)("releases a persistent thread if Codex ignores the opt-in on ACP v%s", async version => {
        const client = await connectSession(version, {openSession: false});
        onTestFinished(() => client.connection.close());
        client.setCodexResponse("thread/start", async () => codexResponse("thread/start"));
        const unsubscribe = vi.spyOn(client.appServer, "threadUnsubscribe");
        await expect(client.request("session/new", {cwd, mcpServers: [], _meta: {codex: {ephemeral: true}}}))
            .rejects.toMatchObject({code: -32600});
        expect(unsubscribe).toHaveBeenCalledExactlyOnceWith({threadId: sessionId});
    });

    it.each([
        [1, {ephemeral: true}],
        [2, {codex: {ephemeral: true}}],
    ] as const)("forks an ephemeral thread on ACP v%s with _meta %j", async (version, meta) => {
        const client = await connectSession(version);
        onTestFinished(() => client.connection.close());
        client.setCodexResponse("thread/fork", async () => ({
            ...codexResponse("thread/resume") as object,
            thread: {...createThread(), id: "fork-thread", ephemeral: true, path: null},
        }));
        const fork = vi.spyOn(client.appServer, "threadFork");

        const response = await client.request("session/fork", {
            sessionId, cwd, mcpServers: [], _meta: meta,
        });

        expect(response.sessionId).toBe("fork-thread");
        expect(fork).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            threadId: sessionId, ephemeral: true,
        }));
        await expect(client.request("session/fork", {
            sessionId: "fork-thread", cwd, mcpServers: [],
        })).rejects.toMatchObject({code: -32600});
    });

    it.each([1, 2] as const)("releases a persistent fork if Codex ignores the opt-in on ACP v%s", async version => {
        const client = await connectSession(version);
        onTestFinished(() => client.connection.close());
        client.setCodexResponse("thread/fork", async () => ({
            ...codexResponse("thread/resume") as object,
            thread: {...createThread(), id: "fork-thread"},
        }));
        const unsubscribe = vi.spyOn(client.appServer, "threadUnsubscribe");

        await expect(client.request("session/fork", {
            sessionId, cwd, mcpServers: [], _meta: {ephemeral: true},
        })).rejects.toMatchObject({code: -32600});
        expect(unsubscribe).toHaveBeenCalledExactlyOnceWith({threadId: "fork-thread"});
    });
});
