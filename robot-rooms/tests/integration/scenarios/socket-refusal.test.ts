/**
 * Integration tests: requests to the sockets' address that the server refuses before any socket is made of them. Each is
 * answered and logged: an error thrown on the way leaves it unanswered, and ends the server's process for everyone. The
 * server's own sockets, on a loopback port.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import http from "http";
import { AddressInfo } from "net";

// The whole module as its default, as the server's bundle has it.
vi.mock("socket.io", async importOriginal => {
    const module = await importOriginal<typeof import("socket.io")>();
    return { ...module, default: module };
});

import "../helpers/serverHarness";
// After the harness, whose mocks the modules it imports must be given.
import SocketsServer from "../../../src/server/sockets/socketsServer";

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const CRAWLER = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

let server: http.Server;
let base: string;

describe("a request the sockets' server refuses", () => {
    beforeAll(async () => {
        server = http.createServer();
        await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        SocketsServer.init(server);
    });

    afterAll(async () => {
        server.closeAllConnections();
        await new Promise<void>(resolve => server.close(() => resolve()));
    });

    beforeEach(() => {
        for (const method of ["log", "error"] as const)
            vi.spyOn(console, method).mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        // As a school's or an office's web filter passes one on.
        ["a WebSocket handshake without its Upgrade header", "/socket.io/?EIO=4&transport=websocket", BROWSER, 400],
        ["one that names no transport", "/socket.io/", BROWSER, 400],
        ["one for a connection the server doesn't know", "/socket.io/?EIO=4&transport=polling&sid=gone", BROWSER, 400],
        ["a bot's", "/socket.io/?EIO=4&transport=polling", CRAWLER, 403],
    ])("is answered, and logged by what it asked for: %s", async (_what, address, userAgent, status) => {
        const response = await fetch(`${base}${address}`, {headers: {"User-Agent": userAgent}});

        expect(response.status).toBe(status);
        expect(vi.mocked(console.error).mock.calls).toEqual([[expect.stringContaining(`GET ${address},`)]]);
    });
});
