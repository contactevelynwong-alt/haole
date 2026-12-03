// Lumen custom server: Next.js + a WebSocket endpoint (/ws) on the same port. Localhost only.
import { createServer } from "node:http";
import { parse } from "node:url";
import next from "next";
import { WebSocketServer, type WebSocket } from "ws";
import { ClientMessage } from "./src/shared/protocol";
import { getSession, type LiveSession } from "./src/server/tutor/session";
import { getDb } from "./src/server/db";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

const app = next({ dev, hostname: host, port });
const handle = app.getRequestHandler();

await app.prepare();
getDb();

const server = createServer((req, res) => {
  handle(req, res, parse(req.url!, true));
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 24 * 1024 * 1024 });
const upgradeNext = app.getUpgradeHandler();

server.on("upgrade", (req, socket, head) => {
  const { pathname } = parse(req.url ?? "/");
  if (pathname === "/ws") {
    // Only accept same-machine browser origins.
    const origin = req.headers.origin ?? "";
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  } else {
    upgradeNext(req, socket, head);
  }
});

wss.on("connection", (ws: WebSocket) => {
  let session: LiveSession | null = null;
  ws.on("message", async (raw) => {
    let msg: ClientMessage;
    try {
      const parsed = ClientMessage.safeParse(JSON.parse(raw.toString()));
      if (!parsed.success) {
        ws.send(JSON.stringify({ type: "error", message: "Bad message: " + parsed.error.issues[0]?.message, code: "protocol" }));
        return;
      }
      msg = parsed.data;
    } catch {
      return;
    }
    if (msg.type === "ping") return ws.send(JSON.stringify({ type: "pong" }));
    if (msg.type === "hello") {
      session?.detach(ws);
      session = getSession(msg.lessonId);
      session.attach(ws);
      return;
    }
    if (!session) return;
    try {
      await session.handle(msg);
    } catch (e: any) {
      console.error("[lumen] handler error", e);
      ws.send(JSON.stringify({ type: "error", message: String(e?.message ?? e).slice(0, 300) }));
    }
  });
  ws.on("close", () => session?.detach(ws));
});

server.listen(port, host, () => {
  console.log(`\n  ✦ Lumen is running at http://${host === "127.0.0.1" ? "localhost" : host}:${port}\n`);
});
