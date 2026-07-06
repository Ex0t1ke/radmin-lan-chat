// Валидация и санитизация. Общая для UI (ранняя проверка ввода)
// и сервера (авторитетная проверка перед сохранением/рассылкой).

import {
  MAX_NICKNAME_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MAX_MESSAGE_LENGTH
} from './constants'

// ASCII control-символы (0x00–0x1F) и DEL (0x7F).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x1F\x7F]/g

/**
 * Убирает управляющие символы и обрезает пробелы по краям.
 * Защищает от «пустых» сообщений и порчи UI управляющими кодами.
 */
export function sanitizeText(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.replace(CONTROL_CHARS, '').trim()
}

export function isValidNickname(name: unknown): boolean {
  if (typeof name !== 'string') return false
  const n = name.trim()
  return n.length >= 1 && n.length <= MAX_NICKNAME_LENGTH
}

export function isValidPort(port: unknown): boolean {
  const p = Number(port)
  return Number.isInteger(p) && p >= 1 && p <= 65535
}

export function isValidIPv4(ip: unknown): boolean {
  if (typeof ip !== 'string') return false
  const parts = ip.trim().split('.')
  if (parts.length !== 4) return false
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false
    const n = Number(part)
    return n >= 0 && n <= 255
  })
}

export function isValidMessage(text: unknown): boolean {
  const t = sanitizeText(text)
  return t.length >= 1 && t.length <= MAX_MESSAGE_LENGTH
}

export function sanitizeGroupName(name: unknown): string {
  return sanitizeText(name).slice(0, MAX_GROUP_NAME_LENGTH)
}
