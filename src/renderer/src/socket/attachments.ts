// Кэш загруженных вложений: attachmentId -> object URL.
// Байты запрашиваются у Host по требованию (ленивая загрузка картинок/аудио/файлов)
// и переиспользуются между рендерами.

import { downloadAttachment } from './socketClient'

const urlCache = new Map<string, string>()

/**
 * Возвращает blob-URL вложения, при первом обращении скачивая его с Host.
 * Возвращает null, если скачать не удалось (нет доступа / соединения).
 */
export async function loadAttachmentUrl(attachmentId: string): Promise<string | null> {
  const cached = urlCache.get(attachmentId)
  if (cached) return cached

  const res = await downloadAttachment(attachmentId)
  if (!res.ok || !res.data) return null

  const blob = new Blob([res.data], { type: res.mimeType || 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  urlCache.set(attachmentId, url)
  return url
}

/** Скачивает вложение и инициирует его сохранение как файла в системе. */
export async function saveAttachmentToDisk(attachmentId: string, fileName: string): Promise<boolean> {
  const url = await loadAttachmentUrl(attachmentId)
  if (!url) return false

  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  return true
}
