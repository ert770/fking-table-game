import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import type { ClientToServer, ServerToClient } from '@shanhai/shared';
import { Room, randomCode } from './room';
import { MemoryRoomStore, type RoomStore } from './store';

// 開發模式固定 3001（Vite 代理到這裡）；正式環境用平台給的 PORT
const isDev = process.argv.includes('--dev');
const PORT = Number((isDev ? process.env.SERVER_PORT : process.env.PORT) ?? 3001);
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, '../../client/dist');

const app = express();
const http = createServer(app);
const io = new Server<ClientToServer, ServerToClient>(http, {
  cors: { origin: process.env.CORS_ORIGIN?.split(',') ?? true },
});
const store: RoomStore = new MemoryRoomStore();

/** socket.id → 所在房間與 token */
const sessions = new Map<string, { code: string; token: string }>();

function broadcast(room: Room) {
  for (const [sid, sess] of sessions) {
    if (sess.code !== room.code) continue;
    const view = room.viewFor(sess.token);
    if (view) io.to(sid).emit('room', view);
  }
}

function newRoom(mode: '1v1' | '2v2', tutorial: boolean): Room {
  let code = randomCode();
  while (store.get(code)) code = randomCode();
  const room = new Room(code, mode, tutorial, broadcast);
  store.set(room);
  return room;
}

function bind(socket: Socket, code: string, token: string) {
  const prev = sessions.get(socket.id);
  if (prev && prev.code !== code) store.get(prev.code)?.disconnect(prev.token);
  // 同一 token 的舊連線（例如重新整理）讓位給新連線
  for (const [sid, s] of sessions) if (s.token === token && sid !== socket.id) sessions.delete(sid);
  sessions.set(socket.id, { code, token });
}

io.on('connection', (socket) => {
  const withRoom = <T>(fn: (room: Room, token: string) => T): T | undefined => {
    const sess = sessions.get(socket.id);
    const room = sess && store.get(sess.code);
    if (!sess || !room) {
      socket.emit('error', '你不在任何房間');
      return undefined;
    }
    const r = fn(room, sess.token);
    broadcast(room);
    return r;
  };

  socket.on('createRoom', ({ name, mode, tutorial, token }, cb) => {
    if (!token || (mode !== '1v1' && mode !== '2v2')) return cb({ ok: false, error: '參數錯誤' });
    const room = newRoom(mode, !!tutorial);
    room.join(token, name);
    bind(socket, room.code, token);
    cb({ ok: true, code: room.code });
    broadcast(room);
  });

  socket.on('joinRoom', ({ name, code, token }, cb) => {
    const room = store.get(String(code).toUpperCase().trim());
    if (!room) return cb({ ok: false, error: '找不到這個房間' });
    const r = room.join(token, name);
    if (!r.ok) return cb(r);
    bind(socket, room.code, token);
    cb({ ok: true });
    broadcast(room);
  });

  socket.on('leaveRoom', () => {
    const sess = sessions.get(socket.id);
    if (!sess) return;
    const room = store.get(sess.code);
    sessions.delete(socket.id);
    if (room) {
      room.leave(sess.token);
      broadcast(room);
    }
  });

  socket.on('setTeam', (team) => withRoom((room, token) => room.setTeam(token, team === 1 ? 1 : 0)));
  socket.on('startGame', (cb) => cb(withRoom((room, token) => room.start(token)) ?? { ok: false }));
  socket.on('submitDraft', (pick, cb) => cb(withRoom((room, token) => room.submitDraft(token, pick)) ?? { ok: false }));
  socket.on('submitLead', (idx, cb) => cb(withRoom((room, token) => room.submitLead(token, idx)) ?? { ok: false }));
  socket.on('submitAction', (action, cb) =>
    cb(withRoom((room, token) => room.submitAction(token, action)) ?? { ok: false }),
  );
  socket.on('submitReplacement', (idx, cb) =>
    cb(withRoom((room, token) => room.submitReplacement(token, idx)) ?? { ok: false }),
  );
  socket.on('chat', ({ text, channel }) =>
    withRoom((room, token) => room.addChat(token, String(text ?? ''), channel === 'team' ? 'team' : 'all')),
  );
  socket.on('rematch', () => withRoom((room, token) => room.rematch(token)));

  socket.on('disconnect', () => {
    const sess = sessions.get(socket.id);
    sessions.delete(socket.id);
    if (!sess) return;
    const room = store.get(sess.code);
    if (!room) return;
    // 若同一 token 已有新連線，就不算斷線
    if ([...sessions.values()].some((s) => s.token === sess.token)) return;
    room.disconnect(sess.token);
    broadcast(room);
  });
});

// 斷線逾時與空房清理
setInterval(() => {
  for (const code of store.codes()) {
    const room = store.get(code)!;
    if (room.sweep()) broadcast(room);
    const stale = room.isEmpty() && room.seats.every((s) => Date.now() - (s.disconnectedAt ?? 0) > 10 * 60_000);
    if (room.seats.length === 0 || stale) {
      room.dispose();
      store.delete(code);
    }
  }
}, 5_000);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: store.codes().length });
});

if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

http.listen(PORT, () => {
  console.log(`山海異獸伺服器已啟動：http://localhost:${PORT}`);
});
