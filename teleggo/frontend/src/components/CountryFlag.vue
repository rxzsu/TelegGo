<script setup lang="ts">
defineProps<{ code: string }>()
</script>

<template>
  <svg class="h-4 w-6 shrink-0 rounded-[4px] object-cover shadow-xs ring-1 ring-white/10" viewBox="0 0 24 16" fill="none">
    <!-- RU -->
    <template v-if="code === 'RU'">
      <rect width="24" height="5.33" fill="#FFFFFF" />
      <rect y="5.33" width="24" height="5.34" fill="#0039A6" />
      <rect y="10.67" width="24" height="5.33" fill="#D52B1E" />
    </template>
    <!-- KZ -->
    <template v-else-if="code === 'KZ'">
      <rect width="24" height="16" fill="#00AFCA" />
      <circle cx="12" cy="8" r="3" fill="#FEC50C" />
    </template>
    <!-- BY -->
    <template v-else-if="code === 'BY'">
      <rect width="24" height="10.67" fill="#D22730" />
      <rect y="10.67" width="24" height="5.33" fill="#009739" />
      <rect width="4" height="16" fill="#FFFFFF" />
    </template>
    <!-- UA -->
    <template v-else-if="code === 'UA'">
      <rect width="24" height="8" fill="#0057B7" />
      <rect y="8" width="24" height="8" fill="#FFD700" />
    </template>
    <!-- UZ -->
    <template v-else-if="code === 'UZ'">
      <rect width="24" height="5.33" fill="#0099B5" />
      <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
      <rect y="10.67" width="24" height="5.33" fill="#1EB53A" />
    </template>
    <!-- AM -->
    <template v-else-if="code === 'AM'">
      <rect width="24" height="5.33" fill="#D90012" />
      <rect y="5.33" width="24" height="5.34" fill="#0033A0" />
      <rect y="10.67" width="24" height="5.33" fill="#F2A800" />
    </template>
    <!-- GE -->
    <template v-else-if="code === 'GE'">
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect x="10.5" width="3" height="16" fill="#FF0000" />
      <rect y="6.5" width="24" height="3" fill="#FF0000" />
    </template>
    <!-- AZ -->
    <template v-else-if="code === 'AZ'">
      <rect width="24" height="5.33" fill="#00B5E2" />
      <rect y="5.33" width="24" height="5.34" fill="#EF3340" />
      <rect y="10.67" width="24" height="5.33" fill="#509E2F" />
    </template>
    <!-- US -->
    <template v-else-if="code === 'US'">
      <rect width="24" height="16" fill="#B22234" />
      <rect y="2" width="24" height="2" fill="#FFFFFF" />
      <rect y="6" width="24" height="2" fill="#FFFFFF" />
      <rect y="10" width="24" height="2" fill="#FFFFFF" />
      <rect y="14" width="24" height="2" fill="#FFFFFF" />
      <rect width="11" height="8" fill="#3C3B6E" />
    </template>
    <!-- GB -->
    <template v-else-if="code === 'GB'">
      <rect width="24" height="16" fill="#012169" />
      <rect x="10" width="4" height="16" fill="#FFFFFF" />
      <rect y="6" width="24" height="4" fill="#FFFFFF" />
      <rect x="10.8" width="2.4" height="16" fill="#C8102E" />
      <rect y="6.8" width="24" height="2.4" fill="#C8102E" />
    </template>
    <!-- DE -->
    <template v-else-if="code === 'DE'">
      <rect width="24" height="5.33" fill="#000000" />
      <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
      <rect y="10.67" width="24" height="5.33" fill="#FFCE00" />
    </template>
    <!-- FR -->
    <template v-else-if="code === 'FR'">
      <rect width="8" height="16" fill="#0055A4" />
      <rect x="8" width="8" height="16" fill="#FFFFFF" />
      <rect x="16" width="8" height="16" fill="#EF4135" />
    </template>
    <!-- TR -->
    <template v-else-if="code === 'TR'">
      <rect width="24" height="16" fill="#E30A17" />
      <circle cx="10.5" cy="8" r="3.5" fill="#FFFFFF" />
      <circle cx="11.8" cy="8" r="2.8" fill="#E30A17" />
    </template>
    <!-- AE -->
    <template v-else-if="code === 'AE'">
      <rect x="6" width="18" height="5.33" fill="#00732F" />
      <rect x="6" y="5.33" width="18" height="5.34" fill="#FFFFFF" />
      <rect x="6" y="10.67" width="18" height="5.33" fill="#000000" />
      <rect width="6" height="16" fill="#FF0000" />
    </template>
    <!-- PL -->
    <template v-else-if="code === 'PL'">
      <rect width="24" height="8" fill="#FFFFFF" />
      <rect y="8" width="24" height="8" fill="#DC143C" />
    </template>
    <!-- IT -->
    <template v-else-if="code === 'IT'">
      <rect width="8" height="16" fill="#009246" />
      <rect x="8" width="8" height="16" fill="#FFFFFF" />
      <rect x="16" width="8" height="16" fill="#CE2B37" />
    </template>
    <!-- ES -->
    <template v-else-if="code === 'ES'">
      <rect width="24" height="4" fill="#AA151B" />
      <rect y="4" width="24" height="8" fill="#F1BF00" />
      <rect y="12" width="24" height="4" fill="#AA151B" />
    </template>
    <!-- NL -->
    <template v-else-if="code === 'NL'">
      <rect width="24" height="5.33" fill="#AE1C28" />
      <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
      <rect y="10.67" width="24" height="5.33" fill="#21468B" />
    </template>
    <template v-else>
      <rect width="24" height="16" fill="#3A3A3C" />
    </template>
  </svg>
</template>
