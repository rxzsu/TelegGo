import type { Ref } from 'vue'
import { TeleggoService } from '../../../bindings/teleggo'
import { tdlib } from '../../tdlib/api'
const MEDIA_CACHE_LIMIT = 250

// Owns the LRU cache of decoded data URLs and the file -> message/chat refs.
// Keeping it out of the main store cuts down the update-handler noise.
export function createMediaController(
  chats: Ref<Record<number, any>>,
  messages: Ref<Record<number, any[]>>
) {
  const fileToChatIds = new Map<number, Set<number>>()
  const fileToMessages = new Map<number, Map<string, { chatId: number; msgId: number }>>()
  const mediaCache = new Map<number, string>()

  function cacheMedia(fileId: number, url: string) {
    if (mediaCache.has(fileId)) mediaCache.delete(fileId)
    mediaCache.set(fileId, url)
    while (mediaCache.size > MEDIA_CACHE_LIMIT) {
      const oldest = mediaCache.keys().next().value
      if (oldest === undefined) break
      mediaCache.delete(oldest)
    }
  }

  function getCachedMedia(fileId: number): string | undefined {
    const url = mediaCache.get(fileId)
    if (url) {
      mediaCache.delete(fileId)
      mediaCache.set(fileId, url)
    }
    return url
  }

  function ensureMessagePhoto(chatId: number, msgId: number, file: any) {
    if (!file?.id) return
    const cached = getCachedMedia(file.id)
    if (cached) {
      const msg = messages.value[chatId]?.find((m) => m.id === msgId)
      if (msg) msg.photoUrl = cached
      return
    }
    let refs = fileToMessages.get(file.id)
    if (!refs) {
      refs = new Map()
      fileToMessages.set(file.id, refs)
    }
    const refKey = `${chatId}:${msgId}`
    const alreadyTracked = refs.has(refKey)
    refs.set(refKey, { chatId, msgId })
    if (file.local?.is_downloading_completed && file.local.path) {
      TeleggoService.ReadLocalFileDataURL(file.local.path).then((url) => {
        if (!url) return
        cacheMedia(file.id, url)
        const msg = messages.value[chatId]?.find((m) => m.id === msgId)
        if (msg) msg.photoUrl = url
      })
    } else if (!alreadyTracked) {
      tdlib.downloadFile({ file_id: file.id, priority: 16, offset: 0, limit: 0, synchronous: false })
    }
  }

  function ensureAvatar(chatId: number, file: any) {
    if (!file?.id) return
    const cached = getCachedMedia(file.id)
    if (cached) {
      if (chats.value[chatId]) chats.value[chatId].avatarUrl = cached
      return
    }
    let ids = fileToChatIds.get(file.id)
    if (!ids) {
      ids = new Set()
      fileToChatIds.set(file.id, ids)
    }
    const alreadyTracked = ids.size > 0
    ids.add(chatId)
    if (file.local?.is_downloading_completed && file.local.path) {
      TeleggoService.ReadLocalFileDataURL(file.local.path).then((url) => {
        if (!url) return
        cacheMedia(file.id, url)
        if (chats.value[chatId]) chats.value[chatId].avatarUrl = url
      })
    } else if (!alreadyTracked) {
      tdlib.downloadFile({ file_id: file.id, priority: 32, offset: 0, limit: 0, synchronous: false })
    }
  }

  function handleFileUpdate(file: any) {
    if (!file?.local?.is_downloading_completed || !file.local.path) return
    const ids = fileToChatIds.get(file.id)
    const msgRefs = fileToMessages.get(file.id)
    if ((ids && ids.size > 0) || (msgRefs && msgRefs.size > 0)) {
      TeleggoService.ReadLocalFileDataURL(file.local.path).then((url) => {
        if (!url) return
        cacheMedia(file.id, url)
        ids?.forEach((chatId) => {
          if (chats.value[chatId]) chats.value[chatId].avatarUrl = url
        })
        msgRefs?.forEach(({ chatId, msgId }) => {
          const msg = messages.value[chatId]?.find((m) => m.id === msgId)
          if (msg) msg.photoUrl = url
        })
      })
    }
  }

  function clear() {
    fileToChatIds.clear()
    fileToMessages.clear()
    mediaCache.clear()
  }

  return { cacheMedia, getCachedMedia, ensureMessagePhoto, ensureAvatar, handleFileUpdate, clear }
}
