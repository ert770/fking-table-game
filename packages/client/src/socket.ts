import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient } from '@shanhai/shared';

export const socket: Socket<ServerToClient, ClientToServer> = io({ autoConnect: true });

/** 每個分頁一個身分（sessionStorage），重新整理仍可回到同一座位 */
export function getToken(): string {
  let t = sessionStorage.getItem('shanhai-token');
  if (!t) {
    t = crypto.randomUUID();
    sessionStorage.setItem('shanhai-token', t);
  }
  return t;
}

export const roomMemory = {
  get: () => sessionStorage.getItem('shanhai-room'),
  set: (code: string) => sessionStorage.setItem('shanhai-room', code),
  clear: () => sessionStorage.removeItem('shanhai-room'),
};

export const nameMemory = {
  get: () => localStorage.getItem('shanhai-name') ?? '',
  set: (n: string) => localStorage.setItem('shanhai-name', n),
};
