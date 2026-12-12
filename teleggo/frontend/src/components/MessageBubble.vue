<script setup lang="ts">
import { computed } from 'vue'
import type { MessageItem } from '../stores/telegram'
import { formatTime } from '../utils/format'
import { escapeHtml } from '../utils/richtext'

const props = defineProps<{
  msg: MessageItem
  showSender: boolean
  isRead: boolean
}>()

const emit = defineEmits<{
  preview: [url: string]
  reply: []
  remove: []
  react: [emoji: string]
  edit: []
  forward: []
}>()

const bodyHtml = computed(() => props.msg.html ?? escapeHtml(props.msg.text))
</script>

<template>
  <div
    :class="[
      'group relative w-fit max-w-[68%] rounded-2xl text-[14px] leading-snug',
      props.msg.photoUrl && !props.msg.text
        ? 'p-0 bg-transparent'
        : props.msg.isOutgoing
          ? 'ml-auto rounded-br-[6px] bg-[#0a84ff] px-3.5 py-2 text-white'
          : 'mr-auto rounded-bl-[6px] bg-[#1c1c1e] px-3.5 py-2 text-white/95',
      props.msg.isOutgoing ? 'ml-auto' : 'mr-auto',
    ]"
  >
    <div
      v-if="props.showSender && props.msg.senderName && !(props.msg.photoUrl && !props.msg.text)"
      class="mb-0.5 text-[12px] font-medium text-[#64d2ff]"
    >
      {{ props.msg.senderName }}
    </div>

    <div v-if="props.msg.photoUrl" class="relative">
      <img
        :src="props.msg.photoUrl"
        @click="emit('preview', props.msg.photoUrl!)"
        :class="[
          'max-h-72 cursor-pointer rounded-2xl object-cover transition hover:opacity-95',
          props.msg.text ? 'mb-1.5' : '',
        ]"
      />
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

    <div v-if="props.msg.text" class="flex items-end gap-2">
      <span class="rich-text whitespace-pre-wrap break-words" v-html="bodyHtml" />
      <span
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

    <div v-if="props.msg.reactions?.length" class="mt-1.5 flex flex-wrap gap-1">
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
      <button v-if="props.msg.isOutgoing" @click="emit('edit')" class="px-1 text-[11px] text-white/75 hover:text-white" title="Изменить">✎</button>
      <button @click="emit('remove')" class="px-1 text-[11px] text-[#ff453a]/85 hover:text-[#ff453a]" title="Удалить">✕</button>
    </div>
  </div>
</template>
