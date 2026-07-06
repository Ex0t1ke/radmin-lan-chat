// Общие константы, используемые и сервером (main), и UI (renderer).

/** Идентификатор общей комнаты, доступной всем подключённым. */
export const LOBBY_ROOM_ID = 'lobby'
export const LOBBY_ROOM_NAME = 'Lobby'

/** Ограничения безопасности / валидации. */
export const MAX_MESSAGE_LENGTH = 1000
export const MAX_NICKNAME_LENGTH = 24
export const MAX_GROUP_NAME_LENGTH = 40

/** Сколько последних сообщений хранить и отдавать на комнату. */
export const HISTORY_LIMIT = 150

/** Порт по умолчанию для авто-поиска и подсказки в UI. */
export const DEFAULT_PORT = 4545

/** Максимальный размер вложения (файл/голосовое), байт. */
export const MAX_FILE_SIZE = 25 * 1024 * 1024

/** Максимальная длительность голосового сообщения, секунд. */
export const MAX_VOICE_DURATION_SEC = 120

/** Через сколько мс сервер сам сбрасывает статус «печатает», если стоп-события не было. */
export const TYPING_TIMEOUT_MS = 5000
