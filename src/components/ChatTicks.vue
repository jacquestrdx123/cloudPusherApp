<template>
  <ion-icon
    class="ticks"
    :class="`ticks--${status}`"
    :icon="status === 'sent' ? checkmarkOutline : checkmarkDoneOutline"
    :aria-label="label"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon } from '@ionic/vue'
import { checkmarkDoneOutline, checkmarkOutline } from 'ionicons/icons'
import type { ChatTickStatus } from '@/types/chat'

const props = defineProps<{ status: ChatTickStatus }>()

const label = computed(
  () => ({ sent: 'Sent', delivered: 'Delivered', read: 'Read' })[props.status],
)
</script>

<style scoped>
.ticks {
  flex: none;
  font-size: 1.4em;
  vertical-align: -0.15em;
  color: var(--ion-color-medium);
}

.ticks--read {
  color: #34b7f1;
}
</style>
