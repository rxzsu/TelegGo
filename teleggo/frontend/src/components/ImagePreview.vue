<script setup lang="ts">
defineProps<{ url: string | null }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div
    v-if="url"
    @click="emit('close')"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-md"
  >
    <img :src="url" class="max-h-full max-w-full rounded-2xl object-contain shadow-2xl" />
  </div>
</template>
