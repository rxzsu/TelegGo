<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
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
const previewImageUrl = ref<string | null>(null)
const qrDataUrl = ref('')
const messagesRef = ref<HTMLElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const showScrollDown = ref(false)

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
  scrollToBottom()
}

const scrollToBottom = (smooth = true) => {
  nextTick(() => {
    const el = messagesRef.value
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    showScrollDown.value = false
  })
}

const onMessagesScroll = () => {
  const el = messagesRef.value
  if (!el) return
  const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  showScrollDown.value = distFromBottom > 180
  if (el.scrollTop < 40 && tg.activeChatId) {
    tg.loadMoreHistory(tg.activeChatId)
  }
}

watch(
  () => tg.activeChatId,
  () => scrollToBottom(false)
)

watch(
  () => tg.activeMessages.length,
  () => {
    if (!showScrollDown.value) scrollToBottom(true)
  }
)

const imageExtensions = /\.(png|jpe?g|gif|webp|bmp|heic|avif)$/i

const isImageFile = (file: File) =>
  file.type.startsWith('image/') || imageExtensions.test(file.name)

const isImagePath = (path: string) => imageExtensions.test(path)

const sendBase64File = async (file: File) => {
  try {
    const base64 = await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => {
        const res = reader.result as string
        resolve(res.split(',')[1] ?? null)
      }
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(file)
    })
    if (!base64) return
    const path = await TeleggoService.SaveTempFileBase64(file.name || 'file.bin', base64)
    if (isImageFile(file)) {
      await tg.sendPhoto(path, messageInput.value)
    } else {
      await tg.sendDocument(path, messageInput.value)
    }
  } catch (e) {
    tg.notifyError(e instanceof Error ? e.message : String(e))
  }
}

const sendClipboardPaths = async (paths: string[]) => {
  for (const path of paths) {
    if (isImagePath(path)) {
      await tg.sendPhoto(path, messageInput.value)
    } else {
      await tg.sendDocument(path, messageInput.value)
    }
  }
  messageInput.value = ''
  scrollToBottom()
}

const handlePaste = async (e: ClipboardEvent) => {
  if (!tg.activeChatId) return

  // Files copied in Explorer are exposed by WebView2 directly in some cases.
  const files = Array.from(e.clipboardData?.files ?? [])
  if (files.length > 0) {
    e.preventDefault()
    for (const file of files) {
      await sendBase64File(file)
    }
    messageInput.value = ''
    scrollToBottom()
    return
  }

  const items = e.clipboardData?.items
  if (items) {
    const imageFiles: File[] = []
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) imageFiles.push(file)
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault()
      for (const file of imageFiles) {
        await sendBase64File(file)
      }
      messageInput.value = ''
      scrollToBottom()
      return
    }
  }

  // Fallback for Windows WebView2: clipboard files (including screenshots) are
  // not exposed to the DOM, so ask the backend for their absolute paths.
  try {
    const paths = await TeleggoService.ReadClipboardFiles()
    if (paths && paths.length > 0) {
      e.preventDefault()
      await sendClipboardPaths(paths)
    }
  } catch {
    // no files in clipboard, allow normal text paste
  }
}

const handleFileSelect = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  for (const file of files) {
    await sendBase64File(file)
  }
  if (files.length > 0) {
    messageInput.value = ''
    scrollToBottom()
  }
  input.value = ''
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

const formatDateLabel = (unix: number) => {
  if (!unix) return ''
  const d = new Date(unix * 1000)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return 'Сегодня'
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера'
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

const shouldShowDate = (idx: number) => {
  const list = tg.activeMessages
  if (idx === 0) return true
  const prev = new Date(list[idx - 1].date * 1000).toDateString()
  const curr = new Date(list[idx].date * 1000).toDateString()
  return prev !== curr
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

    <!-- Transient non-auth errors (send failures, TDLib runtime errors) -->
    <div
      v-if="tg.lastError"
      class="pointer-events-none fixed left-1/2 top-14 z-40 -translate-x-1/2 rounded-full border border-rose-500/30 bg-rose-500/20 px-4 py-1.5 text-xs text-rose-100 backdrop-blur-md"
    >
      {{ tg.lastError }}
    </div>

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

            <div v-else class="mt-5 flex flex-col items-center gap-3 text-sm text-white/60">
              <span>Подключение к TDLib...</span>
              <button
                v-if="tg.authState === 'uninitialized'"
                type="button"
                @click="tg.init()"
                class="rounded-xl bg-white/[0.07] px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-white/12 hover:text-white"
              >
                Повторить подключение
              </button>
            </div>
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
          <aside class="flex w-[340px] shrink-0 flex-col border-r border-white/6 bg-[#111114] p-3">
            <!-- Search + Settings Row -->
            <div class="mb-2.5 flex items-center gap-2">
              <div class="flex flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-3.5 py-2 text-xs text-white/70 focus-within:bg-white/[0.09]">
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
              <button
                @click="showSettings = !showSettings"
                :class="[
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition',
                  showSettings ? 'bg-[#0a84ff] text-white' : 'bg-white/[0.06] text-white/65 hover:bg-white/12 hover:text-white',
                ]"
                title="Настройки"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
                </svg>
              </button>
            </div>

            <!-- Minimal iOS Settings Panel -->
            <div v-if="showSettings" class="ios-glass mb-2.5 space-y-2.5 rounded-2xl border border-white/10 p-3 shadow-xl">
              <div v-if="tg.me" class="flex items-center gap-2.5 border-b border-white/8 pb-2.5">
                <div class="flex h-9 w-9 items-center justify-center rounded-full bg-[#0a84ff]/20 text-xs font-semibold text-[#0a84ff]">
                  {{ getInitials(tg.me.name) }}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-xs font-semibold text-white">{{ tg.me.name }}</div>
                  <div class="truncate text-[11px] text-white/45">
                    {{ tg.me.username ? `@${tg.me.username}` : tg.me.phone }}
                  </div>
                </div>
              </div>
              <button
                @click="showSettings = false; tg.logout()"
                class="w-full rounded-xl bg-[#ff453a]/15 py-2 text-xs font-medium text-[#ff453a] transition hover:bg-[#ff453a]/25"
              >
                Выйти из аккаунта
              </button>
            </div>

            <!-- Tabs: Все чаты | Личные (or Back from Archive) -->
            <div v-if="tg.activeTab === 'archive'" class="mb-2.5 flex items-center gap-2 px-1">
              <button
                @click="tg.activeTab = 'all'"
                class="flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/12"
              >
                ← Все чаты
              </button>
              <span class="text-xs font-semibold text-white/60">Архив</span>
            </div>
            <div v-else class="mb-2.5 grid grid-cols-2 gap-1 rounded-full bg-white/[0.05] p-1 text-xs font-medium">
              <button
                @click="tg.activeTab = 'all'"
                :class="[
                  'flex items-center justify-center gap-1.5 rounded-full py-1.5 transition',
                  tg.activeTab === 'all' ? 'bg-white/12 text-white' : 'text-white/55 hover:text-white/85',
                ]"
              >
                <span>Все чаты</span>
                <span v-if="tg.totalUnread > 0" class="rounded-full bg-white/15 px-1.5 py-0.2 text-[10px] font-semibold">
                  {{ tg.totalUnread }}
                </span>
              </button>
              <button
                @click="tg.activeTab = 'private'"
                :class="[
                  'rounded-full py-1.5 transition',
                  tg.activeTab === 'private' ? 'bg-white/12 text-white' : 'text-white/55 hover:text-white/85',
                ]"
              >
                Личные
              </button>
            </div>

            <!-- Forum Topics View -->
            <template v-if="tg.activeForumChatId">
              <div class="mb-2.5 flex items-center gap-2.5 px-1">
                <button
                  @click="tg.activeForumChatId = null"
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-white/80 transition hover:bg-white/12"
                >
                  ‹
                </button>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[14px] font-semibold text-white">
                    {{ tg.sortedChats.find((c) => c.id === tg.activeForumChatId)?.title || 'Форум' }}
                  </div>
                  <div class="text-[11px] text-white/45">Темы</div>
                </div>
              </div>

              <div class="flex-1 space-y-1 overflow-y-auto pr-1">
                <button
                  v-for="topic in tg.topics[tg.activeForumChatId] || []"
                  :key="topic.id"
                  @click="tg.selectTopic(tg.activeForumChatId!, topic.id)"
                  :class="[
                    'flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition',
                    tg.activeTopicId === topic.id ? 'bg-[#0a84ff]/20 text-white' : 'hover:bg-white/[0.05] text-white/85',
                  ]"
                >
                  <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-xs font-semibold text-white/70">
                    #
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate text-[13px] font-medium">{{ topic.name }}</span>
                      <span v-if="topic.unreadCount" class="shrink-0 rounded-full bg-[#0a84ff] px-2 py-0.5 text-[10px] font-semibold text-white">
                        {{ topic.unreadCount }}
                      </span>
                    </div>
                    <p class="mt-0.5 truncate text-xs text-white/45">{{ topic.lastMessage || 'Нет сообщений' }}</p>
                  </div>
                </button>
              </div>
            </template>

            <!-- Chat List -->
            <div v-else class="flex-1 space-y-1 overflow-y-auto pr-1">
              <!-- Archive Row -->
              <button
                v-if="tg.activeTab === 'all' && tg.archivedChats.length > 0 && !tg.searchQuery"
                @click="tg.activeTab = 'archive'"
                class="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition hover:bg-white/[0.05]"
              >
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0a84ff] text-white">
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5zM5.12 5l.81-1h12l.94 1H5.12z"/>
                  </svg>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[14px] font-medium text-white">Архив</span>
                    <span v-if="tg.archivedUnread > 0" class="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white/80">
                      {{ tg.archivedUnread }}
                    </span>
                  </div>
                  <p class="mt-0.5 truncate text-xs text-white/45">{{ tg.archivedPreview }}</p>
                </div>
              </button>

              <!-- Chats -->
              <button
                v-for="chat in tg.sortedChats"
                :key="chat.id"
                @click="tg.selectChat(chat.id)"
                :class="[
                  'flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition',
                  tg.activeChatId === chat.id ? 'bg-[#0a84ff]/20 text-white' : 'hover:bg-white/[0.05] text-white/85',
                ]"
              >
                <img
                  v-if="chat.avatarUrl"
                  :src="chat.avatarUrl"
                  :alt="chat.title"
                  class="h-11 w-11 shrink-0 rounded-full object-cover"
                />
                <div
                  v-else
                  class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-white/15 to-white/5 text-xs font-semibold text-white/90"
                >
                  {{ getInitials(chat.title) }}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate text-[14px] font-medium">{{ chat.title }}</span>
                    <div class="flex shrink-0 items-center gap-1.5">
                      <svg
                        v-if="chat.isPinned"
                        class="h-3.5 w-3.5 text-white/35"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" />
                      </svg>
                      <span v-if="chat.unreadCount" class="rounded-full bg-[#0a84ff] px-2 py-0.5 text-[11px] font-semibold text-white">
                        {{ chat.unreadCount }}
                      </span>
                    </div>
                  </div>
                  <p class="mt-0.5 truncate text-xs text-white/45">{{ chat.lastMessage || 'Нет сообщений' }}</p>
                </div>
              </button>
            </div>
          </aside>

          <!-- Chat Area -->
          <section class="relative flex flex-1 flex-col bg-[#09090b] bg-[radial-gradient(ellipse_at_top_right,_rgba(10,132,255,0.04),_transparent_50%)]">
            <div
              v-if="tg.authError"
              class="absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-rose-500/30 bg-rose-500/20 px-4 py-1.5 text-xs text-rose-200 backdrop-blur-md"
            >
              {{ tg.authError }}
            </div>
            <div v-if="!tg.activeChatId" class="flex flex-1 flex-col items-center justify-center gap-3 text-white/35">
              <div class="flex h-14 w-14 items-center justify-center rounded-3xl bg-white/[0.04] text-white/25">
                <svg class="h-7 w-7" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                </svg>
              </div>
              <div class="rounded-full bg-white/[0.04] px-4 py-1.5 text-xs">Выбери чат, чтобы начать общение</div>
            </div>
            <template v-else>
              <!-- Floating Frosted Chat Header Island -->
              <div class="chat-header-vibrancy pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-center px-4 pb-4 pt-3">
                <div class="pointer-events-auto flex items-center gap-3 rounded-2xl border border-white/15 bg-[#1c1c20]/50 px-4 py-2 shadow-2xl backdrop-blur-[8px]">
                  <img
                    v-if="tg.activeChat?.avatarUrl"
                    :src="tg.activeChat.avatarUrl"
                    :alt="tg.activeChat.title"
                    class="h-9 w-9 rounded-full object-cover ring-1 ring-white/10"
                  />
                  <div v-else class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold">
                    {{ getInitials(tg.activeChat?.title || '') }}
                  </div>
                  <div class="text-center">
                    <div class="text-[14px] font-semibold tracking-tight text-white">{{ tg.activeChat?.title }}</div>
                    <div
                      :class="[
                        'text-[11px]',
                        (tg.activeChatId && tg.typingChats[tg.activeChatId]) ||
                        (tg.activeChat?.privateUserId && tg.userStatuses[tg.activeChat.privateUserId] === 'в сети')
                          ? 'text-[#0a84ff]'
                          : 'text-white/50',
                      ]"
                    >
                      {{
                        tg.activeChatId && tg.typingChats[tg.activeChatId]
                          ? tg.typingChats[tg.activeChatId]
                          : tg.activeChat?.isForum
                            ? 'Форум'
                            : tg.activeChat?.isPrivate
                              ? tg.userStatuses[tg.activeChat.privateUserId || 0] || 'был(а) недавно'
                              : 'Группа / Канал'
                      }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Messages -->
              <div
                ref="messagesRef"
                @scroll="onMessagesScroll"
                class="flex flex-1 flex-col gap-1.5 overflow-y-auto px-5 pb-20 pt-20"
              >
                <div class="mt-auto" />
                <template v-for="(msg, idx) in tg.activeMessages" :key="msg.id">
                  <div v-if="shouldShowDate(idx)" class="my-2 self-center rounded-full bg-white/[0.06] px-3 py-1 text-[11px] text-white/60">
                    {{ formatDateLabel(msg.date) }}
                  </div>
                  <div
                    :class="[
                      'group relative w-fit max-w-[68%] rounded-2xl text-[14px] leading-snug',
                      msg.photoUrl && !msg.text
                        ? 'p-0 bg-transparent'
                        : msg.isOutgoing
                          ? 'ml-auto rounded-br-[6px] bg-[#0a84ff] px-3.5 py-2 text-white'
                          : 'mr-auto rounded-bl-[6px] bg-[#1c1c1e] px-3.5 py-2 text-white/95',
                      msg.isOutgoing ? 'ml-auto' : 'mr-auto',
                    ]"
                  >
                    <div
                      v-if="!msg.isOutgoing && !tg.activeChat?.isPrivate && msg.senderName && !(msg.photoUrl && !msg.text)"
                      class="mb-0.5 text-[12px] font-medium text-[#64d2ff]"
                    >
                      {{ msg.senderName }}
                    </div>
                    <div v-if="msg.photoUrl" class="relative">
                      <img
                        :src="msg.photoUrl"
                        @click="previewImageUrl = msg.photoUrl"
                        :class="[
                          'max-h-72 cursor-pointer rounded-2xl object-cover transition hover:opacity-95',
                          msg.text ? 'mb-1.5' : '',
                        ]"
                      />
                      <span
                        v-if="!msg.text"
                        class="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white backdrop-blur-md"
                      >
                        {{ formatTime(msg.date) }}
                        <span v-if="msg.isOutgoing" class="inline-flex items-center">
                          <svg
                            v-if="tg.isMessageRead(msg.id)"
                            class="h-3.5 w-3.5 text-white"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.2"
                          >
                            <path d="M2 13l4 4L15 7" stroke-linecap="round" stroke-linejoin="round" />
                            <path d="M9 13l4 4L22 7" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                          <svg
                            v-else
                            class="h-3.5 w-3.5 text-white/80"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.2"
                          >
                            <path d="M5 13l4 4L19 7" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        </span>
                      </span>
                    </div>
                    <div v-if="msg.text" class="flex items-end gap-2">
                      <span class="whitespace-pre-wrap break-words">{{ msg.text }}</span>
                      <span
                        :class="[
                          'flex shrink-0 translate-y-[1px] items-center gap-1 text-[10px] leading-none',
                          msg.isOutgoing ? 'text-white/75' : 'text-white/40',
                        ]"
                      >
                        {{ formatTime(msg.date) }}
                        <span v-if="msg.isOutgoing" class="inline-flex items-center">
                          <svg
                            v-if="tg.isMessageRead(msg.id)"
                            class="h-3.5 w-3.5 text-white"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.2"
                          >
                            <path d="M2 13l4 4L15 7" stroke-linecap="round" stroke-linejoin="round" />
                            <path d="M9 13l4 4L22 7" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                          <svg
                            v-else
                            class="h-3.5 w-3.5 text-white/80"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.2"
                          >
                            <path d="M5 13l4 4L19 7" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        </span>
                      </span>
                    </div>

                    <!-- Reactions -->
                    <div v-if="msg.reactions?.length" class="mt-1.5 flex flex-wrap gap-1">
                      <button
                        v-for="r in msg.reactions"
                        :key="r.emoji"
                        @click="tg.toggleReaction(msg.chatId, msg.id, r.emoji)"
                        :class="[
                          'flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition',
                          r.isChosen ? 'bg-white/25 text-white' : 'bg-black/25 text-white/80 hover:bg-black/40',
                        ]"
                      >
                        <span>{{ r.emoji }}</span>
                        <span>{{ r.count }}</span>
                      </button>
                    </div>

                    <!-- Hover actions (Reactions / Reply / Delete) -->
                    <div
                      :class="[
                        'pointer-events-none absolute -top-5 flex items-center gap-1 rounded-full border border-white/10 bg-[#1c1c20]/95 px-2 py-1 opacity-0 shadow-lg backdrop-blur-md transition group-hover:pointer-events-auto group-hover:opacity-100',
                        msg.isOutgoing ? 'right-0' : 'left-0',
                      ]"
                    >
                      <button
                        v-for="em in ['👍', '❤️', '🔥', '😂']"
                        :key="em"
                        @click="tg.toggleReaction(msg.chatId, msg.id, em)"
                        class="rounded-full px-1 text-xs transition hover:scale-125"
                      >
                        {{ em }}
                      </button>
                      <span class="mx-0.5 h-3 w-[1px] bg-white/15" />
                      <button
                        @click="tg.replyingTo = msg"
                        class="px-1 text-[11px] text-white/75 hover:text-white"
                        title="Ответить"
                      >
                        ↩
                      </button>
                      <button
                        @click="tg.deleteMessage(msg.chatId, msg.id)"
                        class="px-1 text-[11px] text-[#ff453a]/85 hover:text-[#ff453a]"
                        title="Удалить"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </template>
              </div>

              <!-- Scroll Down Floating Button -->
              <button
                v-if="showScrollDown"
                @click="scrollToBottom(true)"
                class="absolute bottom-20 right-5 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#1c1c20]/70 text-sm text-white/85 shadow-xl backdrop-blur-md transition hover:bg-[#1c1c20]"
                title="Вниз"
              >
                ↓
              </button>

              <!-- Read-only Channel Mute/Unmute Pill -->
              <div
                v-if="tg.activeChat && !tg.activeChat.canSendMessages"
                class="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex justify-center px-4 pb-3.5 pt-2"
              >
                <button
                  @click="tg.toggleMute(tg.activeChat.id)"
                  class="pointer-events-auto rounded-full border border-white/15 bg-[#1c1c20]/45 px-6 py-2.5 text-[13px] font-medium text-white/90 shadow-xl backdrop-blur-md transition hover:bg-[#1c1c20]/65 active:scale-95"
                >
                  {{ tg.activeChat.isMuted ? 'Включить звук' : 'Выключить звук' }}
                </button>
              </div>

              <!-- Floating Blurred Pill Input Bar -->
              <form v-else @submit.prevent="handleSend" class="chat-input-vibrancy pointer-events-none absolute bottom-0 left-0 right-0 z-10 px-4 pb-3.5 pt-2">
                <div
                  v-if="tg.replyingTo"
                  class="pointer-events-auto mb-2 flex items-center justify-between rounded-2xl border-l-2 border-[#0a84ff] bg-[#1c1c20]/45 px-3.5 py-2 text-xs backdrop-blur-md"
                >
                  <div class="min-w-0">
                    <div class="font-medium text-[#0a84ff]">Ответ на {{ tg.replyingTo.senderName || 'сообщение' }}</div>
                    <div class="truncate text-white/55">{{ tg.replyingTo.text || '[Медиа]' }}</div>
                  </div>
                  <button type="button" @click="tg.replyingTo = null" class="ml-2 text-white/50 hover:text-white">✕</button>
                </div>
                <div class="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-[#1c1c20]/40 px-3 py-1.5 shadow-xl backdrop-blur-md focus-within:border-[#0a84ff]/60">
                  <input ref="fileInputRef" type="file" multiple class="hidden" @change="handleFileSelect" />
                  <button
                    type="button"
                    @click="fileInputRef?.click()"
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
                    title="Прикрепить файл"
                  >
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </button>
                  <input
                    v-model="messageInput"
                    @paste="handlePaste"
                    type="text"
                    placeholder="Сообщение..."
                    class="flex-1 bg-transparent py-1.5 text-[14px] text-white outline-none placeholder:text-white/35"
                  />
                  <button
                    type="submit"
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0a84ff] text-white transition hover:bg-[#0a84ff]/90 active:scale-90"
                    title="Отправить"
                  >
                    <svg class="h-4 w-4 translate-x-[0.5px]" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                    </svg>
                  </button>
                </div>
              </form>
            </template>
          </section>
        </Motion>
      </AnimatePresence>
    </main>

    <!-- Fullscreen Image Preview -->
    <div
      v-if="previewImageUrl"
      @click="previewImageUrl = null"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-md"
    >
      <img :src="previewImageUrl" class="max-h-full max-w-full rounded-2xl object-contain shadow-2xl" />
    </div>
  </div>
</template>
