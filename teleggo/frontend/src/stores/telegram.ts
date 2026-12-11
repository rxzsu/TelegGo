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
}

export interface MessageItem {
  id: number
  chatId: number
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

export const useTelegramStore = defineStore('telegram', () => {
  const authState = ref<AuthState>('wait_phone')
  const authError = ref('')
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
  const fileToMessages = new Map<number, { chatId: number; msgId: number }[]>()
  const avatarCache = new Map<number, string>()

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
        return b.order > a.order ? 1 : -1
      })
  })

  const archivedChats = computed(() =>
    Object.values(chats.value)
      .filter((c) => c.isArchived)
      .sort((a, b) => (b.order > a.order ? 1 : -1))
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

  const activeMessages = computed(() =>
    activeChatId.value ? messages.value[activeChatId.value] ?? [] : []
  )

  let initialized = false

  async function init() {
    if (initialized) return
    initialized = true

    Events.On('tdlib:update', (ev: { data: string }) => {
      try {
        const update = JSON.parse(ev.data)
        handleUpdate(update)
      } catch {
        // ignore malformed json
      }
    })

    const hasCreds = await TeleggoService.HasCredentials()
    if (!hasCreds) {
      authState.value = 'missing_credentials'
      return
    }

    await TeleggoService.Start()
    await tdlib.getAuthorizationState()
  }

  function handleUpdate(u: any) {
    switch (u['@type']) {
      case 'updateAuthorizationState': {
        const st = u.authorization_state?.['@type']
        authError.value = ''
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
            setTimeout(() => {
              authState.value = 'wait_password'
            }, 900)
          } else {
            authState.value = 'wait_password'
          }
        } else if (st === 'authorizationStateReady') {
          if (authState.value === 'wait_qr') {
            authState.value = 'qr_success'
            setTimeout(() => {
              authState.value = 'ready'
              tdlib.getMe()
              tdlib.loadChats({ chat_list: { '@type': 'chatListMain' }, limit: 50 })
              tdlib.loadChats({ chat_list: { '@type': 'chatListArchive' }, limit: 20 })
            }, 900)
          } else {
            authState.value = 'ready'
            tdlib.getMe()
            tdlib.loadChats({ chat_list: { '@type': 'chatListMain' }, limit: 50 })
            tdlib.loadChats({ chat_list: { '@type': 'chatListArchive' }, limit: 20 })
          }
        } else if (st === 'authorizationStateClosing' || st === 'authorizationStateClosed') {
          authState.value = 'wait_phone'
        }
        break
      }

      case 'error': {
        console.error('[TDLib error]', u)
        authError.value = `${u.code || ''} ${u.message || 'Ошибка TDLib'}`.trim()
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
          chat.isArchived = u.position.order === '0' ? chat.isArchived : false
          if (u.position.order !== '0') {
            chat.order = u.position.order
            chat.isPinned = !!u.position.is_pinned
          }
        } else if (listType === 'chatListArchive' && u.position.order !== '0') {
          chat.isArchived = true
          chat.order = u.position.order
          chat.isPinned = !!u.position.is_pinned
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
          if ((ids && ids.size > 0) || (msgRefs && msgRefs.length > 0)) {
            TeleggoService.ReadLocalFileDataURL(f.local.path).then((url) => {
              if (!url) return
              avatarCache.set(f.id, url)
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
          if (u.positions?.[0]?.order) {
            chat.order = u.positions[0].order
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
          id: t.info?.message_thread_id || 0,
          name: t.info?.name || 'General',
          unreadCount: t.unread_count || 0,
          isPinned: !!t.is_pinned,
          lastMessage: extractText(t.last_message?.content),
          order: t.order || '0',
        }))
        break
      }

      case 'updateNewMessage': {
        const m = u.message
        if (!m) return
        const list = messages.value[m.chat_id] ?? []
        if (!list.some((x) => x.id === m.id)) {
          const item = mapMessage(m)
          list.push(item)
          messages.value[m.chat_id] = list
          if (m.chat_id === activeChatId.value && !m.is_outgoing) {
            tdlib.viewMessages({ chat_id: m.chat_id, message_ids: [m.id], force_read: true })
          }
        }
        break
      }

      case 'messages': {
        const arr = u.messages as any[] | undefined
        if (!arr || arr.length === 0) return
        const chatId = arr[0].chat_id
        const existing = messages.value[chatId] ?? []
        const seen = new Set(existing.map((x) => x.id))
        const incoming = arr
          .filter((m) => !seen.has(m.id))
          .map((m) => mapMessage(m))
          .reverse()
        const totalLoaded = existing.length + incoming.length
        messages.value[chatId] = [...incoming, ...existing]
        if (chatId === activeChatId.value && incoming.length > 0) {
          tdlib.viewMessages({
            chat_id: chatId,
            message_ids: incoming.map((m) => m.id),
            force_read: true,
          })
        }
        if (arr.length > 0 && totalLoaded < 60 && chatId === activeChatId.value) {
          const oldestId = arr[arr.length - 1].id
          tdlib.getChatHistory({
            chat_id: chatId,
            from_message_id: oldestId,
            offset: 0,
            limit: 60,
            only_local: false,
          })
        }
        break
      }
    }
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

  function mapMessage(m: any): MessageItem {
    let photoFileId: number | undefined
    let text = extractText(m.content)
    if (m.content?.['@type'] === 'messagePhoto') {
      text = m.content.caption?.text || ''
      const sizes = m.content.photo?.sizes as any[] | undefined
      const best = sizes?.[sizes.length - 1]?.photo
      if (best?.id) {
        photoFileId = best.id
        ensureMessagePhoto(m.chat_id, m.id, best)
      }
    }
    return {
      id: m.id,
      chatId: m.chat_id,
      isOutgoing: !!m.is_outgoing,
      senderName: resolveSender(m.sender_id),
      text,
      date: m.date,
      photoFileId,
      replyToMessageId: m.reply_to?.message_id,
      reactions: parseReactions(m.interaction_info?.reactions?.reactions),
    }
  }

  function ensureMessagePhoto(chatId: number, msgId: number, file: any) {
    if (!file?.id) return
    const cached = avatarCache.get(file.id)
    if (cached) {
      const msg = messages.value[chatId]?.find((m) => m.id === msgId)
      if (msg) msg.photoUrl = cached
      return
    }
    const already = fileToMessages.has(file.id)
    if (!already) fileToMessages.set(file.id, [])
    fileToMessages.get(file.id)!.push({ chatId, msgId })
    if (file.local?.is_downloading_completed && file.local.path) {
      TeleggoService.ReadLocalFileDataURL(file.local.path).then((url) => {
        if (url) {
          avatarCache.set(file.id, url)
          const msg = messages.value[chatId]?.find((m) => m.id === msgId)
          if (msg) msg.photoUrl = url
        }
      })
    } else if (!already) {
      tdlib.downloadFile({ file_id: file.id, priority: 16, offset: 0, limit: 0, synchronous: false })
    }
  }

  function ensureAvatar(chatId: number, file: any) {
    if (!file?.id) return
    const cached = avatarCache.get(file.id)
    if (cached && chats.value[chatId]) {
      chats.value[chatId].avatarUrl = cached
      return
    }
    const alreadyTracked = fileToChatIds.has(file.id)
    if (!alreadyTracked) {
      fileToChatIds.set(file.id, new Set())
    }
    fileToChatIds.get(file.id)!.add(chatId)
    if (file.local?.is_downloading_completed && file.local.path) {
      TeleggoService.ReadLocalFileDataURL(file.local.path).then((url) => {
        if (url) {
          avatarCache.set(file.id, url)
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
    activeTopicId.value = null
    activeChatId.value = chatId
    if (chat) {
      chat.unreadCount = 0
    }
    await tdlib.openChat({ chat_id: chatId })
    await tdlib.getChatHistory({
      chat_id: chatId,
      from_message_id: 0,
      offset: 0,
      limit: 80,
      only_local: false,
    })
  }

  async function selectTopic(chatId: number, topicId: number) {
    activeChatId.value = chatId
    activeTopicId.value = topicId
    await tdlib.openChat({ chat_id: chatId })
    await tdlib.getChatHistory({
      chat_id: chatId,
      from_message_id: 0,
      offset: 0,
      limit: 80,
      only_local: false,
    })
  }

  async function sendMessage(text: string) {
    if (!activeChatId.value || !text.trim()) return
    const reply = replyingTo.value
    replyingTo.value = null
    await tdlib.sendMessage({
      chat_id: activeChatId.value,
      ...(reply
        ? { reply_to: { '@type': 'inputMessageReplyToMessage', message_id: reply.id } }
        : {}),
      input_message_content: {
        '@type': 'inputMessageText',
        text: { '@type': 'formattedText', text },
      },
    })
  }

  async function sendPhoto(filePath: string, caption = '') {
    if (!activeChatId.value || !filePath?.trim()) return
    await TeleggoService.SendPhoto(activeChatId.value, filePath.trim(), caption)
  }

  async function sendDocument(filePath: string, caption = '') {
    if (!activeChatId.value || !filePath?.trim()) return
    await tdlib.sendMessage({
      chat_id: activeChatId.value,
      input_message_content: {
        '@type': 'inputMessageDocument',
        document: { '@type': 'inputFileLocal', path: filePath.trim() },
        caption: caption ? { '@type': 'formattedText', text: caption } : undefined,
      },
    })
  }

  async function toggleReaction(chatId: number, messageId: number, emoji: string) {
    const msg = messages.value[chatId]?.find((m) => m.id === messageId)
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
  }

  async function loadMoreHistory(chatId: number) {
    const list = messages.value[chatId]
    if (!list || list.length === 0) return
    await tdlib.getChatHistory({
      chat_id: chatId,
      from_message_id: list[0].id,
      offset: 0,
      limit: 50,
      only_local: false,
    })
  }

  async function toggleMute(chatId: number) {
    const chat = chats.value[chatId]
    if (!chat) return
    const nextMuted = !chat.isMuted
    chat.isMuted = nextMuted
    await tdlib.setChatNotificationSettings({
      chat_id: chatId,
      notification_settings: {
        '@type': 'chatNotificationSettings',
        use_default_mute_for: false,
        mute_for: nextMuted ? 2147483647 : 0,
      },
    })
  }

  async function deleteMessage(chatId: number, messageId: number) {
    await tdlib.deleteMessages({ chat_id: chatId, message_ids: [messageId], revoke: true })
    if (messages.value[chatId]) {
      messages.value[chatId] = messages.value[chatId].filter((m) => m.id !== messageId)
    }
  }

  async function logout() {
    try {
      await tdlib.logOut()
    } finally {
      chats.value = {}
      messages.value = {}
      activeChatId.value = null
      authState.value = 'wait_phone'
    }
  }

  return {
    authState,
    authError,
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
    logout,
  }
})
