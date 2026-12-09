import type { Room } from './room';

/**
 * 房間存取介面。第一版放記憶體；之後要持久化（帳號、戰績、伺服器重開不掉局）
 * 時，實作一個 PostgresRoomStore 換掉即可，不需改動遊戲邏輯。
 */
export interface RoomStore {
  get(code: string): Room | undefined;
  set(room: Room): void;
  delete(code: string): void;
  codes(): string[];
}

export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();
  get(code: string) {
    return this.rooms.get(code);
  }
  set(room: Room) {
    this.rooms.set(room.code, room);
  }
  delete(code: string) {
    this.rooms.delete(code);
  }
  codes() {
    return [...this.rooms.keys()];
  }
}
