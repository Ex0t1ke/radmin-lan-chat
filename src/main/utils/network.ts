// Сетевые утилиты: перечисление локальных IPv4-адресов и поиск свободного порта.
// Никакого выхода в интернет — только локальные интерфейсы (в т.ч. адаптер Radmin VPN).

import { networkInterfaces } from 'os'
import { createServer } from 'net'
import { DEFAULT_PORT } from '@shared/constants'

export interface NetInterface {
  name: string
  address: string
}

/**
 * Возвращает все внешние (не loopback) IPv4-адреса машины.
 * Адаптер Radmin VPN появится здесь как обычный интерфейс (обычно 26.x.x.x).
 */
export function listIPv4Interfaces(): NetInterface[] {
  const nets = networkInterfaces()
  const result: NetInterface[] = []
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs ?? []) {
      // family может быть 'IPv4' (Node <18) или 4 (Node >=18) — учитываем оба.
      const isIPv4 = addr.family === 'IPv4' || (addr.family as unknown as number) === 4
      if (isIPv4 && !addr.internal) {
        result.push({ name, address: addr.address })
      }
    }
  }
  return result
}

/** Проверяет, свободен ли порт для прослушивания. */
export function isPortFree(port: number, host = '0.0.0.0'): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = createServer()
    tester.once('error', () => resolve(false))
    tester.once('listening', () => {
      tester.close(() => resolve(true))
    })
    tester.listen(port, host)
  })
}

/** Ищет первый свободный порт начиная с startPort. */
export async function findFreePort(startPort = DEFAULT_PORT, host = '0.0.0.0'): Promise<number> {
  let port = startPort
  for (let i = 0; i < 500; i++) {
    if (await isPortFree(port, host)) return port
    port++
    if (port > 65535) port = 1024
  }
  throw new Error('Не удалось найти свободный порт')
}
