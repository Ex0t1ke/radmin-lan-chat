// Глобальное состояние UI на zustand. Хранит текущий экран, режим,
// параметры подключения, статус, комнаты, пользователей и сообщения.
// Сам Socket.IO-сокет живёт вне стора (см. socket/socketClient.ts).

import { create } from 'zustand'
import type { ChatMessage, Room, User } from '@shared/protocol'
import { LOBBY_ROOM_ID } from '@shared/constants'

export type Screen = 'welcome' | 'host-setup' | 'client-join' | 'chat'
export type Mode = 'host' | 'client'
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

interface AppState {
  screen: Screen
  mode: Mode | null
  nickname: string

  // Данные подключения (для отображения строки IP:PORT и т.п.)
  hostIp: string
  hostPort: number | null

  status: ConnectionStatus
  statusMessage: string

  rooms: Room[]
  activeRoomId: string
  users: User[]
  /** Сообщения по комнатам: roomId -> список сообщений. */
  messages: Record<string, ChatMessage[]>
  /** Кто печатает в комнате: roomId -> список ников. */
  typingByRoom: Record<string, string[]>

  // ---- Действия ----
  setScreen: (screen: Screen) => void
  setMode: (mode: Mode) => void
  setNickname: (nickname: string) => void
  setConnectionInfo: (ip: string, port: number) => void
  setStatus: (status: ConnectionStatus, message?: string) => void
  setRooms: (rooms: Room[]) => void
  setActiveRoom: (roomId: string) => void
  setUsers: (users: User[]) => void
  addMessage: (message: ChatMessage) => void
  setRoomHistory: (roomId: string, messages: ChatMessage[]) => void
  setTyping: (roomId: string, users: string[]) => void
  reset: () => void
}

const initialState = {
  screen: 'welcome' as Screen,
  mode: null as Mode | null,
  nickname: '',
  hostIp: '',
  hostPort: null as number | null,
  status: 'disconnected' as ConnectionStatus,
  statusMessage: '',
  rooms: [] as Room[],
  activeRoomId: LOBBY_ROOM_ID,
  users: [] as User[],
  messages: {} as Record<string, ChatMessage[]>,
  typingByRoom: {} as Record<string, string[]>
}

export const useStore = create<AppState>((set) => ({
  ...initialState,

  setScreen: (screen) => set({ screen }),
  setMode: (mode) => set({ mode }),
  setNickname: (nickname) => set({ nickname }),
  setConnectionInfo: (hostIp, hostPort) => set({ hostIp, hostPort }),
  setStatus: (status, statusMessage = '') => set({ status, statusMessage }),
  setRooms: (rooms) => set({ rooms }),
  setActiveRoom: (activeRoomId) => set({ activeRoomId }),
  setUsers: (users) => set({ users }),

  addMessage: (message) =>
    set((state) => {
      const list = state.messages[message.roomId] ?? []
      return {
        messages: { ...state.messages, [message.roomId]: [...list, message] }
      }
    }),

  setRoomHistory: (roomId, history) =>
    set((state) => ({
      messages: { ...state.messages, [roomId]: history }
    })),

  setTyping: (roomId, users) =>
    set((state) => ({
      typingByRoom: { ...state.typingByRoom, [roomId]: users }
    })),

  // Полный сброс к экрану приветствия (после разрыва/выхода).
  reset: () => set({ ...initialState, messages: {} })
}))
