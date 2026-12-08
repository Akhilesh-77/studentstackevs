import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { getUserByToken, parseCookies } from './auth.ts';

interface AuthedSocket extends WebSocket {
  userId?: number;
  isAlive?: boolean;
}

const userSockets = new Map<number, Set<AuthedSocket>>();

export function setupRealtimeServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws: AuthedSocket, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const queryToken = url.searchParams.get('token');
    const cookies = parseCookies(req.headers.cookie);
    const token = queryToken || cookies['ss_session'] || '';

    const user = getUserByToken(token);
    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    ws.userId = user.id;
    ws.isAlive = true;

    let set = userSockets.get(user.id);
    if (!set) {
      set = new Set();
      userSockets.set(user.id, set);
    }
    set.add(ws);

    ws.send(JSON.stringify({ type: 'connected', userId: user.id }));

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw));
        if (parsed?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed pings
      }
    });

    ws.on('close', () => {
      if (ws.userId) {
        const s = userSockets.get(ws.userId);
        if (s) {
          s.delete(ws);
          if (s.size === 0) {
            userSockets.delete(ws.userId);
          }
        }
      }
    });
  });

  const interval = setInterval(() => {
    wss.clients.forEach((client) => {
      const sock = client as AuthedSocket;
      if (sock.isAlive === false) {
        return sock.terminate();
      }
      sock.isAlive = false;
      sock.ping();
    });
  }, 30000);

  wss.on('close', () => clearInterval(interval));
  return wss;
}

export function emitToUser(userId: number, event: Record<string, unknown>): void {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const payload = JSON.stringify(event);
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

export function emitToUsers(userIds: number[], event: Record<string, unknown>): void {
  const unique = new Set(userIds);
  for (const id of unique) {
    emitToUser(id, event);
  }
}
