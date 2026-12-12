<script setup lang="ts">
import { computed } from 'vue'
import type { MessageItem } from '../stores/telegram'
import { formatTime } from '../utils/format'
import { escapeHtml } from '../utils/richtext'

const props = defineProps<{
  msg: MessageItem
  showSender: boolean
  isRead: boolean
  feed?: boolean
}>()

const emit = defineEmits<{
  preview: [url: string]
  reply: []
  remove: []
  react: [emoji: string]
  pin: []
  edit: []
  forward: []
}>()

const bodyHtml = computed(() => props.msg.html ?? escapeHtml(props.msg.text))
</script>

<template>
  <div
    :class="[
      props.feed
        ? 'group relative w-full border-b border-white/[0.06] pb-3 text-[14px] leading-snug'
        : 'group relative w-fit max-w-[68%] rounded-2xl text-[14px] leading-snug',
      props.feed
        ? 'bg-transparent p-0'
        : props.msg.photoUrl
          ? 'p-0 bg-transparent'
          : props.msg.isOutgoing
            ? 'ml-auto rounded-br-[6px] bg-[#0a84ff] px-3.5 py-2 text-white'
            : 'mr-auto rounded-bl-[6px] bg-[#1c1c1e] px-3.5 py-2 text-white/95',
      props.feed ? '' : props.msg.isOutgoing ? 'ml-auto' : 'mr-auto',
    ]"
  >
    <div
      v-if="!props.feed && props.showSender && props.msg.senderName"
      class="mb-0.5 text-[12px] font-medium text-[#64d2ff]"
    >
      {{ props.msg.senderName }}
    </div>

    <div v-if="props.msg.photoUrl" class="relative">
      <img
        :src="props.msg.photoUrl"
        @click="emit('preview', props.msg.photoUrl!)"
        :class="[
          'cursor-pointer object-cover transition hover:opacity-95',
          props.msg.isVideoNote
            ? 'h-20 w-20 rounded-full'
            : props.feed
              ? 'block max-h-96 w-full rounded-xl'
              : 'block max-h-72 max-w-full rounded-2xl',
        ]"
      />
      <div v-if="props.msg.isVideo" class="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div class="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 backdrop-blur-md">
          <svg class="ml-0.5 h-4 w-4 text-white" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5l11 7-11 7z" />
          </svg>
        </div>
      </div>
      <span
        v-if="!props.msg.text"
        class="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white backdrop-blur-md"
      >
        {{ formatTime(props.msg.date) }}
        <span v-if="props.msg.isOutgoing" class="inline-flex items-center">
          <svg v-if="props.isRead" class="h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M2 13l4 4L15 7" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M9 13l4 4L22 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else class="h-3.5 w-3.5 text-white/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M5 13l4 4L19 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </span>
    </div>

    <div
      v-if="props.msg.text"
      :class="[
        'flex items-end gap-2',
        props.msg.photoUrl ? 'px-1 pb-0.5 pt-1.5 text-white' : '',
        props.feed ? 'text-white/95' : '',
      ]"
    >
      <span class="rich-text whitespace-pre-wrap break-words" v-html="bodyHtml" />
      <span
        v-if="!props.feed"
        :class="[
          'flex shrink-0 translate-y-[1px] items-center gap-1 text-[10px] leading-none',
          props.msg.isOutgoing ? 'text-white/75' : 'text-white/40',
        ]"
      >
        {{ formatTime(props.msg.date) }}
        <span v-if="props.msg.isOutgoing" class="inline-flex items-center">
          <svg v-if="props.isRead" class="h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M2 13l4 4L15 7" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M9 13l4 4L22 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else class="h-3.5 w-3.5 text-white/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M5 13l4 4L19 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </span>
    </div>

    <div
      v-if="props.msg.reactions?.length"
      :class="['mt-1.5 flex flex-wrap gap-1', props.msg.photoUrl ? 'px-1 pb-1' : '']"
    >
      <button
        v-for="r in props.msg.reactions"
        :key="r.emoji"
        @click="emit('react', r.emoji)"
        :class="[
          'flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition',
          r.isChosen ? 'bg-white/25 text-white' : 'bg-black/25 text-white/80 hover:bg-black/40',
        ]"
      >
        <span>{{ r.emoji }}</span>
        <span>{{ r.count }}</span>
      </button>
    </div>

    <div v-if="props.feed" class="mt-1.5 flex items-center gap-2 text-[11px] text-white/45">
      <span v-if="props.msg.senderName" class="font-medium text-white/65">{{ props.msg.senderName }}</span>
      <span>{{ formatTime(props.msg.date) }}</span>
      <span
        v-if="props.msg.commentCount"
        class="ml-auto flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-white/60"
        title="Комментарии"
      >
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12a8 8 0 01-8 8H7l-4 3V12a8 8 0 018-8h2a8 8 0 018 8z" stroke-linejoin="round" />
        </svg>
        {{ props.msg.commentCount }}
      </span>
    </div>

    <div
      :class="[
        'pointer-events-none absolute -top-5 flex items-center gap-1 rounded-full border border-white/10 bg-[#1c1c20]/95 px-2 py-1 opacity-0 shadow-lg backdrop-blur-md transition group-hover:pointer-events-auto group-hover:opacity-100',
        props.msg.isOutgoing ? 'right-0' : 'left-0',
      ]"
    >
      <button
        v-for="em in ['👍', '❤️', '🔥', '😂']"
        :key="em"
        @click="emit('react', em)"
        class="rounded-full px-1 text-xs transition hover:scale-125"
      >
        {{ em }}
      </button>
      <span class="mx-0.5 h-3 w-[1px] bg-white/15" />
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
