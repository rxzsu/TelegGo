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
}

export interface MessageItem {
  id: number
  chatId: number
  isOutgoing: boolean
  text: string
  date: number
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
  const messages = ref<Record<number, MessageItem[]>>({})
  const searchQuery = ref('')

  const sortedChats = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    return Object.values(chats.value)
      .filter((c) => !q || c.title.toLowerCase().includes(q))
      .sort((a, b) => (b.order > a.order ? 1 : -1))
  })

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
              tdlib.loadChats({ chat_list: { '@type': 'chatListMain' }, limit: 40 })
            }, 900)
          } else {
            authState.value = 'ready'
            tdlib.loadChats({ chat_list: { '@type': 'chatListMain' }, limit: 40 })
          }
        } else if (st === 'authorizationStateClosing' || st === 'authorizationStateClosed') {
          authState.value = 'wait_phone'
        }
        break
      }

      case 'error': {
        authError.value = u.message || 'Ошибка TDLib'
        break
      }

      case 'updateNewChat': {
        const c = u.chat
        if (!c) return
        chats.value[c.id] = {
          id: c.id,
          title: c.title || 'Без названия',
          unreadCount: c.unread_count || 0,
          order: c.positions?.[0]?.order || '0',
          lastMessage: extractText(c.last_message?.content),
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

      case 'updateNewMessage': {
        const m = u.message
        if (!m) return
        const list = messages.value[m.chat_id] ?? []
        if (!list.some((x) => x.id === m.id)) {
          list.push({
            id: m.id,
            chatId: m.chat_id,
            isOutgoing: !!m.is_outgoing,
            text: extractText(m.content),
            date: m.date,
          })
          messages.value[m.chat_id] = list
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
          .map((m) => ({
            id: m.id,
            chatId: m.chat_id,
            isOutgoing: !!m.is_outgoing,
            text: extractText(m.content),
            date: m.date,
          }))
          .reverse()
        messages.value[chatId] = [...incoming, ...existing]
        break
      }
    }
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
    activeChatId.value = chatId
    if (chats.value[chatId]) {
      chats.value[chatId].unreadCount = 0
    }
    await tdlib.openChat({ chat_id: chatId })
    await tdlib.getChatHistory({
      chat_id: chatId,
      from_message_id: 0,
      offset: 0,
      limit: 30,
      only_local: false,
    })
  }

  async function sendMessage(text: string) {
    if (!activeChatId.value || !text.trim()) return
    await tdlib.sendMessage({
      chat_id: activeChatId.value,
      input_message_content: {
        '@type': 'inputMessageText',
        text: { '@type': 'formattedText', text },
      },
    })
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
    sortedChats,
    activeChatId,
    activeChat,
    activeMessages,
    init,
    selectChat,
    requestQrAuth,
    refreshQr,
    submitPhone,
    submitCode,
    submitPassword,
    sendMessage,
    logout,
  }
})
