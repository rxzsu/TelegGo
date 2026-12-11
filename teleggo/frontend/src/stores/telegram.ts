import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { Events } from '@wailsio/runtime'
import { TeleggoService } from '../../bindings/teleggo'
import { tdlib } from '../tdlib/api'

export interface ChatItem {
  id: number
  title: string
  lastMessage?: string
  unreadCount: number
  order: string
  isPinned: boolean
  isPrivate: boolean
  isBot: boolean
  privateUserId?: number
  isArchived: boolean
  isForum: boolean
  canSendMessages: boolean
  isMuted: boolean
  lastReadOutboxMessageId: number
  photoFileId?: number
  avatarUrl?: string
}

export interface ReactionItem {
  emoji: string
  count: number
  isChosen: boolean
}

export interface ForumTopicItem {
  id: number
  name: string
  unreadCount: number
  isPinned: boolean
  lastMessage?: string
  order: string
  lastReadOutboxMessageId: number
}

export interface MessageItem {
  id: number
  chatId: number
  topicId?: number
  isOutgoing: boolean
  senderName?: string
  text: string
  date: number
  photoFileId?: number
  photoUrl?: string
  replyToMessageId?: number
  reactions?: ReactionItem[]
}

export type AuthState =
  | 'uninitialized'
  | 'missing_credentials'
  | 'wait_phone'
  | 'wait_qr'
  | 'qr_success'
  | 'wait_code'
  | 'wait_password'
  | 'ready'

// Maximum number of decoded media data URLs kept in memory. Messages keep
// their own photoUrl reference, so this bounds the number of full images that
// can be loaded by scrolling through many chats.
const MEDIA_CACHE_LIMIT = 250
const PHOTO_MAX_SIDE = 800
const HISTORY_PAGE = 80
const HISTORY_MORE = 50

export const useTelegramStore = defineStore('telegram', () => {
  const authState = ref<AuthState>('uninitialized')
  const authError = ref('')
  const lastError = ref('')
  const qrLink = ref('')
  const chats = ref<Record<number, ChatItem>>({})
  const activeChatId = ref<number | null>(null)
  const activeForumChatId = ref<number | null>(null)
  const activeTopicId = ref<number | null>(null)
  const topics = ref<Record<number, ForumTopicItem[]>>({})
  const users = ref<Record<number, string>>({})
  const userStatuses = ref<Record<number, string>>({})
  const typingChats = ref<Record<number, string>>({})
  const botUserIds = ref<Set<number>>(new Set())
  const messages = ref<Record<number, MessageItem[]>>({})
  const me = ref<{ id: number; name: string; username?: string; phone?: string } | null>(null)
  const replyingTo = ref<MessageItem | null>(null)
  const searchQuery = ref('')
  const activeTab = ref<'all' | 'private' | 'archive'>('all')

  const fileToChatIds = new Map<number, Set<number>>()
  const fileToMessages = new Map<number, Map<string, { chatId: number; msgId: number }>>()
  const mediaCache = new Map<number, string>()

  // History loading state, per chat or per forum topic ("<chatId>:<topicId>").
  const loadingHistory = new Set<string>()
  const historyExhausted = new Set<string>()
  const historyRequestLimit = new Map<string, number>()

  let initialized = false
  let initPromise: Promise<void> | null = null
  let eventsBound = false
  let errorTimer: ReturnType<typeof setTimeout> | undefined
  let authTransitionTimer: ReturnType<typeof setTimeout> | undefined

  const sortedChats = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    return Object.values(chats.value)
      .filter((c) => {
        if (activeTab.value === 'archive') return c.isArchived
        if (c.isArchived) return false
        if (activeTab.value === 'private' && (!c.isPrivate || c.isBot || botUserIds.value.has(c.privateUserId || 0))) return false
        return true
      })
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
        if (a.order === b.order) return 0
        return b.order > a.order ? 1 : -1
      })
  })

  const archivedChats = computed(() =>
    Object.values(chats.value)
      .filter((c) => c.isArchived)
      .sort((a, b) => (a.order === b.order ? 0 : b.order > a.order ? 1 : -1))
  )

  const archivedUnread = computed(() =>
    archivedChats.value.reduce((sum, c) => sum + c.unreadCount, 0)
  )

  const archivedPreview = computed(() =>
    archivedChats.value
      .slice(0, 4)
      .map((c) => c.title)
      .join(', ')
  )

  const totalUnread = computed(() =>
    Object.values(chats.value)
      .filter((c) => !c.isArchived)
      .reduce((sum, c) => sum + c.unreadCount, 0)
  )

  const activeChat = computed(() =>
    activeChatId.value ? chats.value[activeChatId.value] ?? null : null
  )

  const activeMessages = computed(() => {
    if (!activeChatId.value) return []
    const list = messages.value[activeChatId.value] ?? []
    const topicId = activeTopicId.value
    if (!topicId) return list
    return list.filter((m) => m.topicId === topicId)
  })

  function notifyError(message: string) {
    lastError.value = message
    if (errorTimer) clearTimeout(errorTimer)
    errorTimer = setTimeout(() => {
      lastError.value = ''
    }, 5000)
  }

  function errorMessage(e: unknown): string {
    if (e instanceof Error) return e.message
    if (typeof e === 'string') return e
    return String((e as any)?.message ?? 'Неизвестная ошибка')
  }

  function bindEvents() {
    if (eventsBound) return
    eventsBound = true
    Events.On('tdlib:update', (ev: { data: string }) => {
      try {
        const update = JSON.parse(ev.data)
        handleUpdate(update)
      } catch {
        // ignore malformed json
      }
    })
  }

  async function init() {
    if (initialized) return
    if (initPromise) return initPromise
    initPromise = (async () => {
      bindEvents()
      authError.value = ''
      try {
        const hasCreds = await TeleggoService.HasCredentials()
        if (!hasCreds) {
          authState.value = 'missing_credentials'
          return
        }
        await TeleggoService.Start()
        initialized = true
        await tdlib.getAuthorizationState()
      } catch (e) {
        authState.value = 'uninitialized'
        authError.value = errorMessage(e)
      }
    })().finally(() => {
      initPromise = null
    })
    return initPromise
  }

  function clearAuthTransition() {
    if (authTransitionTimer) {
      clearTimeout(authTransitionTimer)
      authTransitionTimer = undefined
    }
  }

  function loadInitialChats() {
    tdlib.getMe()
    tdlib.loadChats({ chat_list: { '@type': 'chatListMain' }, limit: 50 })
    tdlib.loadChats({ chat_list: { '@type': 'chatListArchive' }, limit: 20 })
  }

  function isMessageInActiveView(m: { chatId: number; topicId?: number }): boolean {
    if (m.chatId !== activeChatId.value) return false
    if (activeTopicId.value) return m.topicId === activeTopicId.value
    return true
  }

  function handleUpdate(u: any) {
    switch (u['@type']) {
      case 'updateAuthorizationState': {
        const st = u.authorization_state?.['@type']
        authError.value = ''
        clearAuthTransition()
        if (st === 'authorizationStateWaitTdlibParameters') {
          TeleggoService.SendTdlibParameters()
        } else if (st === 'authorizationStateWaitPhoneNumber') {
          authState.value = 'wait_phone'
        } else if (st === 'authorizationStateWaitOtherDeviceConfirmation') {
          authState.value = 'wait_qr'
          qrLink.value = u.authorization_state?.link || ''
        } else if (st === 'authorizationStateWaitCode') {
          authState.value = 'wait_code'
        } else if (st === 'authorizationStateWaitPassword') {
          if (authState.value === 'wait_qr') {
            authState.value = 'qr_success'
            authTransitionTimer = setTimeout(() => {
              authState.value = 'wait_password'
            }, 900)
          } else {
            authState.value = 'wait_password'
          }
        } else if (st === 'authorizationStateReady') {
          if (authState.value === 'wait_qr') {
            authState.value = 'qr_success'
            authTransitionTimer = setTimeout(() => {
              authState.value = 'ready'
              loadInitialChats()
            }, 900)
          } else {
            authState.value = 'ready'
            loadInitialChats()
          }
        } else if (st === 'authorizationStateClosing' || st === 'authorizationStateClosed') {
          clearAuthTransition()
          authState.value = 'wait_phone'
        }
        break
      }

      case 'error': {
        console.error('[TDLib error]', u)
        const msg = `${u.code || ''} ${u.message || 'Ошибка TDLib'}`.trim()
        if (authState.value === 'ready') {
          notifyError(msg)
        } else {
          authError.value = msg
        }
        break
      }

      case 'updateChatReadOutbox': {
        const chat = chats.value[u.chat_id]
        if (chat) {
          chat.lastReadOutboxMessageId = u.last_read_outbox_message_id || 0
        }
        break
      }

      case 'updateChatNotificationSettings': {
        const chat = chats.value[u.chat_id]
        if (chat && u.notification_settings) {
          chat.isMuted = (u.notification_settings.mute_for || 0) > 0
        }
        break
      }

      case 'updateChatAction': {
        const act = u.action?.['@type']
        if (act === 'chatActionCancel') {
          delete typingChats.value[u.chat_id]
        } else if (act === 'chatActionTyping') {
          typingChats.value[u.chat_id] = 'печатает...'
          setTimeout(() => {
            delete typingChats.value[u.chat_id]
          }, 5000)
        }
        break
      }

      case 'updateMessageInteractionInfo': {
        const msg = messages.value[u.chat_id]?.find((m) => m.id === u.message_id)
        if (msg) {
          msg.reactions = parseReactions(u.interaction_info?.reactions?.reactions)
        }
        break
      }

      case 'updateNewChat': {
        const c = u.chat
        if (!c) return
        const mainPos = c.positions?.find((p: any) => p.list?.['@type'] === 'chatListMain')
        const archPos = c.positions?.find((p: any) => p.list?.['@type'] === 'chatListArchive')
        const pos = mainPos || archPos || c.positions?.[0]
        const small = c.photo?.small
        const isPrivate = c.type?.['@type'] === 'chatTypePrivate'
        const privateUserId = isPrivate ? c.type?.user_id : undefined
        chats.value[c.id] = {
          id: c.id,
          title: c.title || 'Без названия',
          unreadCount: c.unread_count || 0,
          order: pos?.order || '0',
          isPinned: !!pos?.is_pinned,
          isPrivate,
          isBot: privateUserId ? botUserIds.value.has(privateUserId) : false,
          privateUserId,
          isArchived: !mainPos && !!archPos,
          isForum: !!c.view_as_topics,
          canSendMessages: c.permissions?.can_send_basic_messages !== false,
          isMuted: (c.notification_settings?.mute_for || 0) > 0,
          lastReadOutboxMessageId: c.last_read_outbox_message_id || 0,
          photoFileId: small?.id,
          lastMessage: extractText(c.last_message?.content),
        }
        if (small) {
          ensureAvatar(c.id, small)
        }
        break
      }

      case 'updateChatPosition': {
        const chat = chats.value[u.chat_id]
        if (!chat || !u.position) return
        const listType = u.position.list?.['@type']
        if (listType === 'chatListMain') {
          if (u.position.order === '0') {
            chat.order = '0'
            chat.isPinned = false
          } else {
            chat.isArchived = false
            chat.order = u.position.order
            chat.isPinned = !!u.position.is_pinned
          }
        } else if (listType === 'chatListArchive') {
          if (u.position.order === '0') {
            chat.isArchived = false
          } else {
            chat.isArchived = true
            chat.order = u.position.order
            chat.isPinned = !!u.position.is_pinned
          }
        }
        break
      }

      case 'updateChatPhoto': {
        const chat = chats.value[u.chat_id]
        if (chat && u.photo?.small) {
          chat.photoFileId = u.photo.small.id
          ensureAvatar(u.chat_id, u.photo.small)
        }
        break
      }

      case 'updateFile': {
        const f = u.file
        if (f?.local?.is_downloading_completed && f.local.path) {
          const ids = fileToChatIds.get(f.id)
          const msgRefs = fileToMessages.get(f.id)
          if ((ids && ids.size > 0) || (msgRefs && msgRefs.size > 0)) {
            TeleggoService.ReadLocalFileDataURL(f.local.path).then((url) => {
              if (!url) return
              cacheMedia(f.id, url)
              ids?.forEach((cid) => {
                if (chats.value[cid]) {
                  chats.value[cid].avatarUrl = url
                }
              })
              msgRefs?.forEach(({ chatId, msgId }) => {
                const msg = messages.value[chatId]?.find((m) => m.id === msgId)
                if (msg) msg.photoUrl = url
              })
            })
          }
        }
        break
      }

      case 'updateDeleteMessages': {
        if (u.from_cache) break
        const list = messages.value[u.chat_id]
        if (list && Array.isArray(u.message_ids)) {
          const del = new Set<number>(u.message_ids)
          messages.value[u.chat_id] = list.filter((m) => !del.has(m.id))
        }
        break
      }

      case 'user': {
        if (u.id && !me.value) {
          me.value = {
            id: u.id,
            name: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'User',
            username: u.usernames?.active_usernames?.[0] || u.username,
            phone: u.phone_number ? `+${u.phone_number}` : undefined,
          }
        }
        break
      }

      case 'updateChatLastMessage': {
        const chat = chats.value[u.chat_id]
        if (chat) {
          chat.lastMessage = extractText(u.last_message?.content)
          const mainPos = u.positions?.find((p: any) => p.list?.['@type'] === 'chatListMain')
          const archPos = u.positions?.find((p: any) => p.list?.['@type'] === 'chatListArchive')
          const pos = mainPos || archPos || u.positions?.[0]
          if (pos?.order) {
            chat.order = pos.order
          }
        }
        break
      }

      case 'updateUser': {
        const usr = u.user
        if (usr?.id) {
          users.value[usr.id] = [usr.first_name, usr.last_name].filter(Boolean).join(' ') || usr.username || 'User'
          if (usr.type?.['@type'] === 'userTypeBot') {
            botUserIds.value.add(usr.id)
          }
          userStatuses.value[usr.id] = formatUserStatus(usr.status)
        }
        break
      }

      case 'updateUserStatus': {
        if (u.user_id && u.status) {
          userStatuses.value[u.user_id] = formatUserStatus(u.status)
        }
        break
      }

      case 'forumTopics': {
        const fId = activeForumChatId.value
        if (!fId || !Array.isArray(u.topics)) break
        topics.value[fId] = u.topics.map((t: any) => ({
          id: t.info?.forum_topic_id || 0,
          name: t.info?.name || 'General',
          unreadCount: t.unread_count || 0,
          isPinned: !!t.is_pinned,
          lastMessage: extractText(t.last_message?.content),
          order: String(t.order ?? 0),
          lastReadOutboxMessageId: t.last_read_outbox_message_id || 0,
        }))
        break
      }

      case 'updateForumTopic': {
        const list = topics.value[u.chat_id]
        const topic = list?.find((t) => t.id === u.forum_topic_id)
        if (topic) {
          topic.isPinned = !!u.is_pinned
          topic.lastReadOutboxMessageId = u.last_read_outbox_message_id || 0
        }
        break
      }

      case 'updateNewMessage': {
        const m = u.message
        if (!m) return
        const item = mapMessage(m)
        const list = messages.value[m.chat_id] ?? []
        if (!list.some((x) => x.id === m.id)) {
          list.push(item)
          messages.value[m.chat_id] = list
        }
        if (!m.is_outgoing && isMessageInActiveView(item)) {
          tdlib.viewMessages({ chat_id: m.chat_id, message_ids: [m.id], force_read: true })
        }
        break
      }

      case 'messages': {
        const arr = u.messages as any[] | undefined
        if (!arr || arr.length === 0) return
        const chatId = arr[0].chat_id
        const mapped = arr.map((m) => mapMessage(m))
        const topicId = mapped[0].topicId ?? null
        const key = historyKey(chatId, topicId)
        const requested = historyRequestLimit.get(key)
        historyRequestLimit.delete(key)
        loadingHistory.delete(key)
        if (requested !== undefined && arr.length < requested) {
          historyExhausted.add(key)
        }

        const existing = messages.value[chatId] ?? []
        const seen = new Set(existing.map((x) => x.id))
        const incoming = mapped
          .filter((m) => !seen.has(m.id))
          .reverse()
        messages.value[chatId] = [...incoming, ...existing]

        const visible = mapped.filter((m) => isMessageInActiveView(m))
        if (visible.length > 0) {
          tdlib.viewMessages({
            chat_id: chatId,
            message_ids: visible.map((m) => m.id),
            force_read: true,
          })
        }
        break
      }
    }
  }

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
      // refresh LRU position
      mediaCache.delete(fileId)
      mediaCache.set(fileId, url)
    }
    return url
  }

  function minithumbnailUrl(photo: any): string | undefined {
    const data = photo?.minithumbnail?.data
    if (!data) return undefined
    return `data:image/jpeg;base64,${data}`
  }

  // Pick a reasonably sized photo instead of the original full-resolution one.
  function pickPhotoSize(photo: any): any {
    const sizes = (photo?.sizes as any[] | undefined) ?? []
    if (sizes.length === 0) return undefined
    let best = sizes[0]
    for (const size of sizes) {
      if (Math.max(size.width || 0, size.height || 0) <= PHOTO_MAX_SIDE) {
        best = size
      } else {
        break
      }
    }
    return best.photo
  }

  function parseReactions(raw: any[] | undefined): ReactionItem[] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined
    return raw
      .filter((r) => r.type?.['@type'] === 'reactionTypeEmoji')
      .map((r) => ({
        emoji: r.type.emoji,
        count: r.total_count || 1,
        isChosen: !!r.is_chosen,
      }))
  }

  function toTopicId(topic: any): number | undefined {
    if (!topic) return undefined
    if (topic['@type'] === 'messageTopicForum') return topic.forum_topic_id || undefined
    if (topic['@type'] === 'messageTopicThread') return topic.message_thread_id || undefined
    return undefined
  }

  function mapMessage(m: any): MessageItem {
    let photoFileId: number | undefined
    let photoUrl: string | undefined
    let text = extractText(m.content)
    if (m.content?.['@type'] === 'messagePhoto') {
      text = m.content.caption?.text || ''
      const photo = m.content.photo
      const file = pickPhotoSize(photo)
      if (file?.id) {
        photoFileId = file.id
        photoUrl = getCachedMedia(file.id) || minithumbnailUrl(photo)
        ensureMessagePhoto(m.chat_id, m.id, file)
      }
    }
    return {
      id: m.id,
      chatId: m.chat_id,
      topicId: toTopicId(m.topic_id),
      isOutgoing: !!m.is_outgoing,
      senderName: resolveSender(m.sender_id),
      text,
      date: m.date,
      photoFileId,
      photoUrl,
      replyToMessageId: m.reply_to?.message_id,
      reactions: parseReactions(m.interaction_info?.reactions?.reactions),
    }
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
        if (url) {
          cacheMedia(file.id, url)
          const msg = messages.value[chatId]?.find((m) => m.id === msgId)
          if (msg) msg.photoUrl = url
        }
      })
    } else if (!alreadyTracked) {
      tdlib.downloadFile({ file_id: file.id, priority: 16, offset: 0, limit: 0, synchronous: false })
    }
  }

  function ensureAvatar(chatId: number, file: any) {
    if (!file?.id) return
    const cached = getCachedMedia(file.id)
    if (cached) {
      if (chats.value[chatId]) {
        chats.value[chatId].avatarUrl = cached
      }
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
        if (url) {
          cacheMedia(file.id, url)
          if (chats.value[chatId]) {
            chats.value[chatId].avatarUrl = url
          }
        }
      })
    } else if (!alreadyTracked) {
      tdlib.downloadFile({ file_id: file.id, priority: 32, offset: 0, limit: 0, synchronous: false })
    }
  }

  function formatUserStatus(status: any): string {
    if (!status) return ''
    switch (status['@type']) {
      case 'userStatusOnline':
        return 'в сети'
      case 'userStatusRecently':
        return 'был(а) недавно'
      case 'userStatusLastWeek':
        return 'был(а) на этой неделе'
      case 'userStatusLastMonth':
        return 'был(а) в этом месяце'
      case 'userStatusOffline': {
        if (!status.was_online) return 'был(а) недавно'
        const d = new Date(status.was_online * 1000)
        return `был(а) в ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
      }
      default:
        return ''
    }
  }

  function resolveSender(sender: any): string {
    if (!sender) return ''
    if (sender['@type'] === 'messageSenderUser') {
      return users.value[sender.user_id] || `User ${sender.user_id}`
    }
    if (sender['@type'] === 'messageSenderChat') {
      return chats.value[sender.chat_id]?.title || ''
    }
    return ''
  }

  function extractText(content: any): string {
    if (!content) return ''
    if (content['@type'] === 'messageText') {
      return content.text?.text || ''
    }
    return `[${content['@type']?.replace('message', '') || 'Media'}]`
  }

  function historyKey(chatId: number, topicId: number | null): string {
    return topicId ? `${chatId}:${topicId}` : String(chatId)
  }

  function requestHistory(chatId: number, topicId: number | null, fromMessageId: number, limit: number) {
    const key = historyKey(chatId, topicId)
    if (loadingHistory.has(key)) return
    if (fromMessageId > 0 && historyExhausted.has(key)) return
    if (fromMessageId === 0) historyExhausted.delete(key)
    loadingHistory.add(key)
    historyRequestLimit.set(key, limit)
    if (topicId) {
      tdlib.getMessageThreadHistory({
        chat_id: chatId,
        message_id: topicId,
        from_message_id: fromMessageId,
        offset: 0,
        limit,
      })
    } else {
      tdlib.getChatHistory({
        chat_id: chatId,
        from_message_id: fromMessageId,
        offset: 0,
        limit,
        only_local: false,
      })
    }
    // A response normally arrives quickly; if TDLib rejects the request, make
    // sure the view can be retried instead of staying locked forever.
    setTimeout(() => {
      if (loadingHistory.delete(key)) {
        historyRequestLimit.delete(key)
      }
    }, 10000)
  }

  async function requestQrAuth() {
    if (authState.value === 'wait_qr') return
    authError.value = ''
    authState.value = 'wait_qr'
    await tdlib.requestQrCodeAuthentication({ other_user_ids: [] })
  }

  async function refreshQr() {
    authError.value = ''
    await tdlib.requestQrCodeAuthentication({ other_user_ids: [] })
  }

  async function submitPhone(phone: string) {
    authError.value = ''
    await tdlib.setAuthenticationPhoneNumber({ phone_number: phone })
  }

  async function submitCode(code: string) {
    authError.value = ''
    await tdlib.checkAuthenticationCode({ code })
  }

  async function submitPassword(password: string) {
    authError.value = ''
    await tdlib.checkAuthenticationPassword({ password })
  }

  async function selectChat(chatId: number) {
    const chat = chats.value[chatId]
    if (chat?.isForum) {
      activeForumChatId.value = chatId
      activeChatId.value = null
      activeTopicId.value = null
      replyingTo.value = null
      await tdlib.getForumTopics({
        chat_id: chatId,
        query: '',
        offset_date: 0,
        offset_message_id: 0,
        offset_forum_topic_id: 0,
        limit: 50,
      })
      return
    }
    activeForumChatId.value = null
    activeTopicId.value = null
    activeChatId.value = chatId
    replyingTo.value = null
    if (chat) {
      chat.unreadCount = 0
    }
    await tdlib.openChat({ chat_id: chatId })
    requestHistory(chatId, null, 0, HISTORY_PAGE)
  }

  async function selectTopic(chatId: number, topicId: number) {
    activeChatId.value = chatId
    activeTopicId.value = topicId
    replyingTo.value = null
    const topic = topics.value[chatId]?.find((t) => t.id === topicId)
    if (topic) topic.unreadCount = 0
    await tdlib.openChat({ chat_id: chatId })
    requestHistory(chatId, topicId, 0, HISTORY_PAGE)
  }

  async function sendMessage(text: string) {
    if (!activeChatId.value || !text.trim()) return
    const reply = replyingTo.value
    const topicId = activeTopicId.value
    replyingTo.value = null
    try {
      await tdlib.sendMessage({
        chat_id: activeChatId.value,
        ...(topicId
          ? { topic_id: { '@type': 'messageTopicForum', forum_topic_id: topicId } }
          : {}),
        ...(reply
          ? { reply_to: { '@type': 'inputMessageReplyToMessage', message_id: reply.id } }
          : {}),
        input_message_content: {
          '@type': 'inputMessageText',
          text: { '@type': 'formattedText', text },
        },
      })
    } catch (e) {
      notifyError(errorMessage(e))
    }
  }

  async function sendPhoto(filePath: string, caption = '') {
    if (!activeChatId.value || !filePath?.trim()) return
    try {
      await TeleggoService.SendPhoto(activeChatId.value, filePath.trim(), caption, activeTopicId.value ?? 0)
    } catch (e) {
      notifyError(errorMessage(e))
    }
  }

  async function sendDocument(filePath: string, caption = '') {
    if (!activeChatId.value || !filePath?.trim()) return
    const topicId = activeTopicId.value
    try {
      await tdlib.sendMessage({
        chat_id: activeChatId.value,
        ...(topicId
          ? { topic_id: { '@type': 'messageTopicForum', forum_topic_id: topicId } }
          : {}),
        input_message_content: {
          '@type': 'inputMessageDocument',
          document: { '@type': 'inputFileLocal', path: filePath.trim() },
          caption: caption ? { '@type': 'formattedText', text: caption } : undefined,
        },
      })
    } catch (e) {
      notifyError(errorMessage(e))
    }
  }

  async function toggleReaction(chatId: number, messageId: number, emoji: string) {
    const msg = messages.value[chatId]?.find((m) => m.id === messageId)
    const snapshot = msg?.reactions ? JSON.parse(JSON.stringify(msg.reactions)) as ReactionItem[] : undefined
    const existing = msg?.reactions?.find((r) => r.emoji === emoji)
    const chosen = existing?.isChosen
    if (msg) {
      if (!msg.reactions) msg.reactions = []
      if (chosen && existing) {
        existing.count = Math.max(0, existing.count - 1)
        existing.isChosen = false
        msg.reactions = msg.reactions.filter((r) => r.count > 0)
      } else if (existing) {
        existing.count += 1
        existing.isChosen = true
      } else {
        msg.reactions.push({ emoji, count: 1, isChosen: true })
      }
    }
    try {
      if (chosen) {
        await tdlib.removeMessageReaction({
          chat_id: chatId,
          message_id: messageId,
          reaction_type: { '@type': 'reactionTypeEmoji', emoji },
        })
      } else {
        await tdlib.addMessageReaction({
          chat_id: chatId,
          message_id: messageId,
          reaction_type: { '@type': 'reactionTypeEmoji', emoji },
          is_big: false,
        })
      }
    } catch (e) {
      if (msg) msg.reactions = snapshot
      notifyError(errorMessage(e))
    }
  }

  async function loadMoreHistory(chatId: number) {
    const list = messages.value[chatId]
    if (!list || list.length === 0) return
    const topicId = activeTopicId.value
    const visible = topicId ? list.filter((m) => m.topicId === topicId) : list
    if (visible.length === 0) return
    requestHistory(chatId, topicId, visible[0].id, HISTORY_MORE)
  }

  async function toggleMute(chatId: number) {
    const chat = chats.value[chatId]
    if (!chat) return
    const nextMuted = !chat.isMuted
    chat.isMuted = nextMuted
    try {
      await tdlib.setChatNotificationSettings({
        chat_id: chatId,
        notification_settings: {
          '@type': 'chatNotificationSettings',
          use_default_mute_for: false,
          mute_for: nextMuted ? 2147483647 : 0,
        },
      })
    } catch (e) {
      chat.isMuted = !nextMuted
      notifyError(errorMessage(e))
    }
  }

  async function deleteMessage(chatId: number, messageId: number) {
    try {
      await tdlib.deleteMessages({ chat_id: chatId, message_ids: [messageId], revoke: true })
    } catch (e) {
      notifyError(errorMessage(e))
    }
  }

  function isMessageRead(messageId: number): boolean {
    if (activeTopicId.value && activeChatId.value) {
      const topic = topics.value[activeChatId.value]?.find((t) => t.id === activeTopicId.value)
      return messageId <= (topic?.lastReadOutboxMessageId || 0)
    }
    return messageId <= (activeChat.value?.lastReadOutboxMessageId || 0)
  }

  async function logout() {
    try {
      await tdlib.logOut()
    } catch (e) {
      notifyError(errorMessage(e))
    } finally {
      chats.value = {}
      messages.value = {}
      topics.value = {}
      activeChatId.value = null
      activeForumChatId.value = null
      activeTopicId.value = null
      authState.value = 'wait_phone'
      initialized = false
      mediaCache.clear()
    }
  }

  return {
    authState,
    authError,
    lastError,
    qrLink,
    searchQuery,
    activeTab,
    sortedChats,
    archivedChats,
    archivedUnread,
    archivedPreview,
    totalUnread,
    activeChatId,
    activeForumChatId,
    activeTopicId,
    topics,
    activeChat,
    activeMessages,
    userStatuses,
    typingChats,
    me,
    replyingTo,
    init,
    selectChat,
    selectTopic,
    requestQrAuth,
    refreshQr,
    submitPhone,
    submitCode,
    submitPassword,
    sendMessage,
    sendPhoto,
    sendDocument,
    toggleReaction,
    toggleMute,
    loadMoreHistory,
    deleteMessage,
    isMessageRead,
    notifyError,
    logout,
  }
})
