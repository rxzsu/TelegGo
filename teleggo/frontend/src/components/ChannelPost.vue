<script setup lang="ts">
import { computed } from 'vue'
import type { MessageItem } from '../stores/telegram'
import { formatCount, formatFeedDate } from '../utils/format'
import { escapeHtml } from '../utils/richtext'

const props = defineProps<{
  msg: MessageItem
  isRead: boolean
}>()

const emit = defineEmits<{
  preview: [url: string]
  reply: []
  remove: []
  react: [emoji: string]
  pin: []
  edit: []
  forward: []
  comments: []
}>()

const bodyHtml = computed(() => props.msg.html ?? escapeHtml(props.msg.text))
</script>

<template>
  <div class="group relative w-full max-w-[560px] self-start">
    <div class="overflow-hidden rounded-2xl bg-[#1c1c1e]">
      <div v-if="props.msg.photoUrl" class="relative">
        <img
          :src="props.msg.photoUrl"
          @click="emit('preview', props.msg.photoUrl!)"
          :class="[
            'cursor-pointer object-cover transition hover:opacity-95',
            props.msg.isVideoNote
              ? 'mx-auto my-3 h-28 w-28 rounded-full'
              : 'max-h-[420px] w-full',
          ]"
        />
        <div v-if="props.msg.isVideo" class="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div class="flex h-11 w-11 items-center justify-center rounded-full bg-black/55">
            <svg class="ml-0.5 h-4 w-4 text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5l11 7-11 7z" />
            </svg>
          </div>
        </div>
      </div>

      <div v-if="props.msg.text" class="px-3 pt-2">
        <span class="rich-text whitespace-pre-wrap break-words text-[14px] leading-snug text-white/95" v-html="bodyHtml" />
      </div>

      <div class="flex items-center gap-3 px-3 py-1.5 text-[11px] text-white/40">
        <span>{{ formatFeedDate(props.msg.date) }}</span>
        <span v-if="props.msg.viewCount" class="flex items-center gap-1">
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
            <circle cx="12" cy="12" r="2.5" />
          </svg>
          {{ formatCount(props.msg.viewCount) }}
        </span>
        <div v-if="props.msg.reactions?.length" class="ml-auto flex flex-wrap gap-1">
          <button
            v-for="r in props.msg.reactions"
            :key="r.emoji"
            @click="emit('react', r.emoji)"
            :class="[
              'flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] transition',
              r.isChosen ? 'bg-[#0a84ff]/25 text-white' : 'bg-white/[0.06] text-white/70 hover:bg-white/10',
            ]"
          >
            <span>{{ r.emoji }}</span>
            <span>{{ r.count }}</span>
          </button>
        </div>
      </div>
    </div>

    <button
      v-if="props.msg.commentCount"
      type="button"
      class="mt-1 flex w-full items-center justify-between rounded-xl bg-[#1c1c1e] px-3 py-2 text-[12px] text-white/65 transition hover:bg-[#232326]"
      @click="emit('comments')"
    >
      <span class="flex items-center gap-2">
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12a8 8 0 01-8 8H7l-4 3V12a8 8 0 018-8h2a8 8 0 018 8z" stroke-linejoin="round" />
        </svg>
        Прокомментировать
      </span>
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div
      :class="[
        'pointer-events-none absolute -top-4 right-0 flex items-center gap-1 rounded-full border border-white/10 bg-[#1c1c20]/95 px-2 py-1 opacity-0 shadow-lg transition group-hover:pointer-events-auto group-hover:opacity-100',
      ]"
    >
      <button @click="emit('reply')" class="px-1 text-[11px] text-white/75 hover:text-white" title="Ответить">↩</button>
      <button @click="emit('forward')" class="px-1 text-[11px] text-white/75 hover:text-white" title="Переслать">↗</button>
      <button
        @click="emit('pin')"
        class="flex items-center px-1 text-white/75 hover:text-white"
        :title="props.msg.isPinned ? 'Открепить' : 'Закрепить'"
      >
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 17v5" stroke-linecap="round" />
          <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6z" stroke-linejoin="round" />
        </svg>
      </button>
      <button v-if="props.msg.isOutgoing" @click="emit('edit')" class="px-1 text-[11px] text-white/75 hover:text-white" title="Изменить">✎</button>
      <button @click="emit('remove')" class="px-1 text-[11px] text-[#ff453a]/85 hover:text-[#ff453a]" title="Удалить">✕</button>
    </div>
  </div>
</template>
