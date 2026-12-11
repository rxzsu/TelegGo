<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { Motion, AnimatePresence } from 'motion-v'
import QRCode from 'qrcode'
import { useTelegramStore } from './stores/telegram'
import { TeleggoService } from '../bindings/teleggo'
import { detectCountryByPhone, detectDefaultCountry, formatPhoneNumber, type Country } from './data/countries'
import CountryFlag from './components/CountryFlag.vue'

const tg = useTelegramStore()

const selectedCountry = ref<Country>(detectDefaultCountry())
const phoneInput = ref(selectedCountry.value.dial + ' ')
const codeInput = ref('')
const passwordInput = ref('')
const messageInput = ref('')
const showSettings = ref(false)
const qrDataUrl = ref('')

watch(
  () => tg.qrLink,
  async (link) => {
    if (!link) {
      qrDataUrl.value = ''
      return
    }
    qrDataUrl.value = await QRCode.toDataURL(link, {
      width: 220,
      margin: 1,
      color: { dark: '#0b0b0d', light: '#ffffff' },
    })
  },
  { immediate: true }
)

// Proxy state
const showProxy = ref(false)
const proxyType = ref<'socks5' | 'http' | 'mtproto'>('socks5')
const proxyServer = ref('')
const proxyPort = ref('1080')
const proxyUser = ref('')
const proxyPass = ref('')
const proxySecret = ref('')
const proxyStatus = ref('')

onMounted(async () => {
  await tg.init()
  const saved = localStorage.getItem('teleggo_proxy')
  if (saved) {
    try {
      const p = JSON.parse(saved)
      proxyType.value = p.proxyType || 'socks5'
      proxyServer.value = p.proxyServer || ''
      proxyPort.value = p.proxyPort || '1080'
      proxyUser.value = p.proxyUser || ''
      proxyPass.value = p.proxyPass || ''
      proxySecret.value = p.proxySecret || ''
      const port = parseInt(proxyPort.value, 10)
      if (proxyServer.value && port > 0) {
        await TeleggoService.AddProxy(
          proxyServer.value,
          port,
          proxyType.value,
          proxyUser.value,
          proxyPass.value,
          proxySecret.value
        )
        proxyStatus.value = 'Прокси подключён'
      }
    } catch {
      // ignore invalid saved proxy
    }
  }
})

const onPhoneInput = (e: Event) => {
  const val = (e.target as HTMLInputElement).value
  const detected = detectCountryByPhone(val)
  if (detected && detected.code !== selectedCountry.value.code) {
    selectedCountry.value = detected
  }
  phoneInput.value = formatPhoneNumber(val, selectedCountry.value)
}

const submitFormattedPhone = () => {
  const clean = '+' + phoneInput.value.replace(/\D/g, '')
  tg.submitPhone(clean)
}

const applyProxy = async () => {
  proxyStatus.value = ''
  const port = parseInt(proxyPort.value, 10)
  if (!proxyServer.value.trim() || isNaN(port) || port <= 0) {
    proxyStatus.value = 'Укажи корректный сервер и порт'
    return
  }
  try {
    await TeleggoService.AddProxy(
      proxyServer.value.trim(),
      port,
      proxyType.value,
      proxyUser.value.trim(),
      proxyPass.value,
      proxySecret.value.trim()
    )
    localStorage.setItem(
      'teleggo_proxy',
      JSON.stringify({
        proxyType: proxyType.value,
        proxyServer: proxyServer.value.trim(),
        proxyPort: proxyPort.value,
        proxyUser: proxyUser.value.trim(),
        proxyPass: proxyPass.value,
        proxySecret: proxySecret.value.trim(),
      })
    )
    proxyStatus.value = 'Прокси подключён'
    setTimeout(() => {
      showProxy.value = false
    }, 600)
  } catch (e: any) {
    proxyStatus.value = e?.message || 'Ошибка настройки прокси'
  }
}

const handleSend = async () => {
  if (!messageInput.value.trim()) return
  const text = messageInput.value
  messageInput.value = ''
  await tg.sendMessage(text)
}

const getInitials = (title: string) => {
  const parts = title.trim().split(/\s+/)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return title.slice(0, 2).toUpperCase() || '?'
}

const formatTime = (unix: number) => {
  if (!unix) return ''
  return new Date(unix * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <div class="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b0b0d] text-[#f5f5f7]">
    <!-- Top Frameless Drag Bar -->
    <header class="wails-drag relative z-20 flex h-11 shrink-0 items-center justify-between border-b border-white/6 px-4">
      <div class="flex items-center gap-2">
        <span class="text-[13px] font-medium tracking-tight text-white/80">TelegGo</span>
      </div>

      <div class="wails-no-drag flex items-center gap-1.5">
        <button
          @click="TeleggoService.MinimizeWindow()"
          class="flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          title="Свернуть"
        >
          <span class="h-[1.5px] w-2.5 bg-current" />
        </button>
        <button
          @click="TeleggoService.ToggleMaximizeWindow()"
          class="flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          title="Развернуть"
        >
          <span class="h-2.5 w-2.5 rounded-[3px] border-[1.5px] border-current" />
        </button>
        <button
          @click="TeleggoService.CloseWindow()"
          class="flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition hover:bg-rose-500/80 hover:text-white"
          title="Закрыть"
        >
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </header>

    <!-- Main Content -->
    <main class="relative z-10 flex flex-1 overflow-hidden">
      <AnimatePresence mode="wait">
        <!-- Missing credentials -->
        <Motion
          v-if="tg.authState === 'missing_credentials'"
          key="missing"
          :initial="{ opacity: 0, scale: 0.96 }"
          :animate="{ opacity: 1, scale: 1 }"
          :exit="{ opacity: 0, scale: 0.96 }"
          :transition="{ type: 'spring', stiffness: 320, damping: 28 }"
          class="flex flex-1 items-center justify-center p-6"
        >
          <div class="ios-glass w-full max-w-md rounded-3xl border border-white/12 p-7 text-center shadow-2xl">
            <h2 class="text-xl font-semibold tracking-tight">Нужны API-ключи</h2>
            <p class="mt-2 text-sm text-white/65">
              Открой <code class="rounded bg-white/10 px-1.5 py-0.5 text-sky-300">teleggo/tdlib.config.json</code>, вставь свои
              <code class="text-white/90">api_id</code> и <code class="text-white/90">api_hash</code>, и перезапусти приложение.
            </p>
          </div>
        </Motion>

        <!-- Auth Flow -->
        <Motion
          v-else-if="tg.authState !== 'ready'"
          key="auth"
          :initial="{ opacity: 0, y: 14 }"
          :animate="{ opacity: 1, y: 0 }"
          :exit="{ opacity: 0, y: -14 }"
          :transition="{ type: 'spring', stiffness: 320, damping: 28 }"
          class="flex flex-1 items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.035),_transparent_55%)] p-6"
        >
          <div class="ios-glass relative w-full max-w-[420px] rounded-[28px] border border-white/10 bg-[#141417]/90 p-7 shadow-2xl">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-3.5">
                <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0a84ff]/15 text-[#0a84ff]">
                  <svg class="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                  </svg>
                </div>
                <div>
                  <h2 class="text-[18px] font-semibold tracking-tight text-white">Вход в Telegram</h2>
                  <p class="text-xs text-white/45">TelegGo Desktop</p>
                </div>
              </div>

              <button
                @click="showProxy = !showProxy"
                :class="[
                  'rounded-full px-3 py-1.5 text-xs font-medium transition',
                  showProxy ? 'bg-[#0a84ff] text-white' : 'bg-white/[0.07] text-white/70 hover:bg-white/12 hover:text-white',
                ]"
              >
                Прокси
              </button>
            </div>

            <!-- iOS Segmented Control (Phone / QR) -->
            <div
              v-if="tg.authState === 'wait_phone' || tg.authState === 'wait_qr'"
              class="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-1 text-xs font-medium"
            >
              <button
                type="button"
                @click="tg.authState = 'wait_phone'"
                :class="[
                  'rounded-lg py-1.5 transition',
                  tg.authState === 'wait_phone' ? 'bg-white/12 text-white shadow-xs' : 'text-white/50 hover:text-white/80',
                ]"
              >
                По номеру
              </button>
              <button
                type="button"
                @click="tg.requestQrAuth()"
                :class="[
                  'rounded-lg py-1.5 transition',
                  tg.authState === 'wait_qr' ? 'bg-white/12 text-white shadow-xs' : 'text-white/50 hover:text-white/80',
                ]"
              >
                По QR-коду
              </button>
            </div>

            <p v-if="tg.authError" class="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
              {{ tg.authError }}
            </p>

            <!-- Proxy Settings Panel -->
            <AnimatePresence>
              <Motion
                v-if="showProxy"
                :initial="{ opacity: 0, height: 0 }"
                :animate="{ opacity: 1, height: 'auto' }"
                :exit="{ opacity: 0, height: 0 }"
                class="overflow-hidden"
              >
                <div class="mt-4 space-y-2.5 rounded-2xl border border-white/10 bg-black/25 p-3.5">
                  <div class="flex gap-1 rounded-xl bg-white/6 p-1 text-xs">
                    <button
                      v-for="t in (['socks5', 'http', 'mtproto'] as const)"
                      :key="t"
                      type="button"
                      @click="proxyType = t"
                      :class="[
                        'flex-1 rounded-lg py-1.5 font-medium uppercase transition',
                        proxyType === t ? 'bg-sky-500 text-white' : 'text-white/60 hover:text-white',
                      ]"
                    >
                      {{ t }}
                    </button>
                  </div>
                  <div class="flex gap-2">
                    <input
                      v-model="proxyServer"
                      placeholder="Сервер (IP / домен)"
                      class="w-full rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs outline-none focus:border-sky-400/60"
                    />
                    <input
                      v-model="proxyPort"
                      placeholder="Порт"
                      class="w-20 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs outline-none focus:border-sky-400/60"
                    />
                  </div>
                  <div v-if="proxyType !== 'mtproto'" class="flex gap-2">
                    <input
                      v-model="proxyUser"
                      placeholder="Логин (опц.)"
                      class="w-1/2 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs outline-none focus:border-sky-400/60"
                    />
                    <input
                      v-model="proxyPass"
                      type="password"
                      placeholder="Пароль"
                      class="w-1/2 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs outline-none focus:border-sky-400/60"
                    />
                  </div>
                  <input
                    v-else
                    v-model="proxySecret"
                    placeholder="Secret"
                    class="w-full rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs outline-none focus:border-sky-400/60"
                  />
                  <div class="flex items-center justify-between pt-1">
                    <span class="text-[11px] text-sky-300">{{ proxyStatus }}</span>
                    <button
                      type="button"
                      @click="applyProxy"
                      class="rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400"
                    >
                      Применить
                    </button>
                  </div>
                </div>
              </Motion>
            </AnimatePresence>

            <!-- QR Success Checkmark Animation -->
            <Motion
              v-if="tg.authState === 'qr_success'"
              :initial="{ opacity: 0, scale: 0.7 }"
              :animate="{ opacity: 1, scale: 1 }"
              :transition="{ type: 'spring', stiffness: 360, damping: 22 }"
              class="mt-6 flex flex-col items-center py-6"
            >
              <div class="flex h-16 w-16 items-center justify-center rounded-full bg-[#30d158]/20 text-[#30d158]">
                <svg class="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M5 13l4 4L19 7" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </div>
              <p class="mt-3 text-sm font-medium text-white/90">QR-код подтверждён</p>
            </Motion>

            <!-- QR Code Step -->
            <div v-else-if="tg.authState === 'wait_qr'" class="mt-5 flex flex-col items-center">
              <div class="rounded-3xl bg-white p-3.5 shadow-lg">
                <img v-if="qrDataUrl" :src="qrDataUrl" alt="QR Code" class="h-44 w-44 rounded-xl" />
                <div v-else class="flex h-44 w-44 items-center justify-center text-xs text-black/50">Генерация QR...</div>
              </div>
              <ol class="mt-4 w-full space-y-1.5 text-xs text-white/55">
                <li>1. Откройте Telegram на телефоне</li>
                <li>2. Перейдите в <span class="text-white/85">Настройки → Устройства → Подключить устройство</span></li>
                <li>3. Наведите камеру на этот экран</li>
              </ol>
              <button
                type="button"
                @click="tg.refreshQr()"
                class="mt-4 rounded-xl bg-white/[0.07] px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-white/12 hover:text-white"
              >
                Обновить QR-код
              </button>
            </div>

            <!-- Phone Step with Auto-detected Country -->
            <form v-else-if="tg.authState === 'wait_phone'" @submit.prevent="submitFormattedPhone" class="mt-5 space-y-4">
              <div class="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 transition focus-within:border-[#0a84ff]/70 focus-within:bg-white/[0.07]">
                <div class="flex items-center gap-2 border-r border-white/10 pr-3">
                  <CountryFlag :code="selectedCountry.code" />
                  <span class="text-xs font-medium text-white/60">{{ selectedCountry.name }}</span>
                </div>
                <input
                  :value="phoneInput"
                  @input="onPhoneInput"
                  type="tel"
                  placeholder="+7 999 000-00-00"
                  class="w-full bg-transparent text-[15px] tracking-wide text-white outline-none placeholder:text-white/30"
                />
              </div>
              <button
                type="submit"
                class="w-full rounded-2xl bg-[#0a84ff] py-3 text-sm font-medium text-white transition hover:bg-[#0a84ff]/90 active:scale-[0.98]"
              >
                Продолжить
              </button>
            </form>

            <!-- Code Step -->
            <form v-else-if="tg.authState === 'wait_code'" @submit.prevent="tg.submitCode(codeInput)" class="mt-5 space-y-3">
              <input
                v-model="codeInput"
                type="text"
                placeholder="Код из Telegram"
                class="w-full rounded-2xl border border-white/10 bg-white/6 px-4 py-3 text-sm outline-none transition focus:border-sky-400/60 focus:bg-white/10"
              />
              <button
                type="submit"
                class="w-full rounded-2xl bg-[#0a84ff] py-3 text-sm font-medium text-white transition hover:bg-[#0a84ff]/90 active:scale-[0.98]"
              >
                Подтвердить код
              </button>
            </form>

            <!-- 2FA Password Step -->
            <form v-else-if="tg.authState === 'wait_password'" @submit.prevent="tg.submitPassword(passwordInput)" class="mt-5 space-y-3">
              <input
                v-model="passwordInput"
                type="password"
                placeholder="Облачный пароль (2FA)"
                class="w-full rounded-2xl border border-white/10 bg-white/6 px-4 py-3 text-sm outline-none transition focus:border-sky-400/60 focus:bg-white/10"
              />
              <button
                type="submit"
                class="w-full rounded-2xl bg-[#0a84ff] py-3 text-sm font-medium text-white transition hover:bg-[#0a84ff]/90 active:scale-[0.98]"
              >
                Войти
              </button>
            </form>

            <div v-else class="mt-5 text-sm text-white/60">Подключение к TDLib...</div>
          </div>
        </Motion>

        <!-- Main Messenger UI -->
        <Motion
          v-else
          key="main"
          :initial="{ opacity: 0 }"
          :animate="{ opacity: 1 }"
          class="flex flex-1 overflow-hidden"
        >
          <!-- iOS-style Sidebar -->
          <aside class="flex w-80 shrink-0 flex-col border-r border-white/6 bg-[#111114] p-3">
            <div class="mb-3 flex items-center justify-between px-1">
              <span class="text-[17px] font-semibold tracking-tight text-white">Чаты</span>
              <button
                @click="showSettings = !showSettings"
                class="rounded-full bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/70 transition hover:bg-white/12 hover:text-white"
              >
                {{ showSettings ? 'Готово' : 'Настройки' }}
              </button>
            </div>

            <!-- Minimal iOS Settings Panel -->
            <div v-if="showSettings" class="mb-3 space-y-2 rounded-2xl border border-white/8 bg-white/[0.04] p-3">
              <div class="text-xs font-medium text-white/50">Аккаунт</div>
              <button
                @click="showSettings = false; tg.logout()"
                class="w-full rounded-xl bg-[#ff453a]/15 py-2 text-xs font-medium text-[#ff453a] transition hover:bg-[#ff453a]/25"
              >
                Выйти из аккаунта
              </button>
            </div>

            <!-- Search Bar -->
            <div class="mb-3 flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-xs text-white/70 focus-within:bg-white/[0.09]">
              <svg class="h-3.5 w-3.5 shrink-0 text-white/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8" />
                <path d="M21 21l-4.35-4.35" stroke-linecap="round" />
              </svg>
              <input
                v-model="tg.searchQuery"
                type="text"
                placeholder="Поиск"
                class="w-full bg-transparent text-[13px] text-white outline-none placeholder:text-white/35"
              />
            </div>

            <!-- Chat List -->
            <div class="flex-1 space-y-1 overflow-y-auto pr-1">
              <button
                v-for="chat in tg.sortedChats"
                :key="chat.id"
                @click="tg.selectChat(chat.id)"
                :class="[
                  'flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition',
                  tg.activeChatId === chat.id ? 'bg-[#0a84ff]/20 text-white' : 'hover:bg-white/[0.05] text-white/85',
                ]"
              >
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-white/15 to-white/5 text-xs font-semibold text-white/90">
                  {{ getInitials(chat.title) }}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate text-[14px] font-medium">{{ chat.title }}</span>
                    <span v-if="chat.unreadCount" class="shrink-0 rounded-full bg-[#0a84ff] px-2 py-0.5 text-[11px] font-semibold text-white">
                      {{ chat.unreadCount }}
                    </span>
                  </div>
                  <p class="mt-0.5 truncate text-xs text-white/45">{{ chat.lastMessage || 'Нет сообщений' }}</p>
                </div>
              </button>
            </div>
          </aside>

          <!-- Chat Area -->
          <section class="flex flex-1 flex-col bg-[#0b0b0d]">
            <div v-if="!tg.activeChatId" class="flex flex-1 flex-col items-center justify-center gap-2 text-white/35">
              <div class="rounded-full bg-white/[0.04] px-4 py-1.5 text-xs">Выбери чат, чтобы начать общение</div>
            </div>
            <template v-else>
              <!-- Chat Header -->
              <div class="flex h-14 shrink-0 items-center gap-3 border-b border-white/6 bg-[#111114]/80 px-5 backdrop-blur-xl">
                <div class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold">
                  {{ getInitials(tg.activeChat?.title || '') }}
                </div>
                <div>
                  <div class="text-[14px] font-semibold text-white">{{ tg.activeChat?.title }}</div>
                  <div class="text-[11px] text-white/45">Telegram</div>
                </div>
              </div>

              <!-- Messages -->
              <div class="flex-1 space-y-2 overflow-y-auto px-5 py-4">
                <div
                  v-for="msg in tg.activeMessages"
                  :key="msg.id"
                  :class="[
                    'flex max-w-[72%] flex-col rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed',
                    msg.isOutgoing
                      ? 'ml-auto rounded-br-md bg-[#0a84ff] text-white'
                      : 'mr-auto rounded-bl-md bg-[#1c1c1e] text-white/95',
                  ]"
                >
                  <span>{{ msg.text }}</span>
                  <span
                    :class="[
                      'mt-1 self-end text-[10px]',
                      msg.isOutgoing ? 'text-white/70' : 'text-white/40',
                    ]"
                  >
                    {{ formatTime(msg.date) }}
                  </span>
                </div>
              </div>

              <!-- Input Bar -->
              <form @submit.prevent="handleSend" class="border-t border-white/6 bg-[#111114]/60 p-3">
                <div class="flex items-center gap-2 rounded-2xl border border-white/8 bg-white/[0.05] px-4 py-1.5 focus-within:border-[#0a84ff]/60">
                  <input
                    v-model="messageInput"
                    type="text"
                    placeholder="Сообщение..."
                    class="flex-1 bg-transparent py-1.5 text-[14px] text-white outline-none placeholder:text-white/35"
                  />
                  <button
                    type="submit"
                    class="rounded-xl bg-[#0a84ff] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#0a84ff]/90 active:scale-95"
                  >
                    Отправить
                  </button>
                </div>
              </form>
            </template>
          </section>
        </Motion>
      </AnimatePresence>
    </main>
  </div>
</template>
