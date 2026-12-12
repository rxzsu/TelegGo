<script setup lang="ts">
import { onMounted } from 'vue'
import { Motion, AnimatePresence } from 'motion-v'
import { useTelegramStore } from './stores/telegram'
import TitleBar from './components/TitleBar.vue'
import AuthView from './components/AuthView.vue'
import ChatSidebar from './components/ChatSidebar.vue'
import ChatView from './components/ChatView.vue'

const tg = useTelegramStore()

onMounted(() => {
  void tg.init()
})
</script>

<template>
  <div class="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b0b0d] text-[#f5f5f7]">
    <TitleBar />

    <div
      v-if="tg.lastError"
      class="pointer-events-none fixed left-1/2 top-14 z-40 -translate-x-1/2 rounded-full border border-rose-500/30 bg-rose-500/20 px-4 py-1.5 text-xs text-rose-100 backdrop-blur-md"
    >
      {{ tg.lastError }}
    </div>

    <main class="relative z-10 flex flex-1 overflow-hidden">
      <AnimatePresence mode="wait">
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

        <Motion
          v-else-if="tg.authState !== 'ready'"
          key="auth"
          :initial="{ opacity: 0, y: 14 }"
          :animate="{ opacity: 1, y: 0 }"
          :exit="{ opacity: 0, y: -14 }"
          :transition="{ type: 'spring', stiffness: 320, damping: 28 }"
          class="flex flex-1 items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.035),_transparent_55%)] p-6"
        >
          <AuthView />
        </Motion>

        <Motion
          v-else
          key="main"
          :initial="{ opacity: 0 }"
          :animate="{ opacity: 1 }"
          class="flex flex-1 overflow-hidden"
        >
          <ChatSidebar />
          <ChatView />
        </Motion>
      </AnimatePresence>
    </main>
  </div>
</template>
