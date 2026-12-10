<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/tabs/inbox" text="" />
        </ion-buttons>
        <ion-title>Notification</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content v-if="notification">
      <article class="detail">
        <p class="detail__meta">
          <span class="channel">{{ notification.channel }}</span>
          <span v-if="notification.companyName">{{ notification.companyName }}</span>
        </p>
        <h1>{{ notification.title }}</h1>
        <p v-if="senderName" class="detail__sender">From {{ senderName }}</p>
        <img
          v-if="mediaUrl"
          class="notification-media"
          :src="mediaUrl"
          alt=""
        />
        <p v-if="notification.body" class="detail__body">{{ notification.body }}</p>
        <ion-button
          v-if="externalUrl"
          expand="block"
          class="detail__link"
          @click="openExternalUrl"
        >
          {{ urlLabel }}
        </ion-button>
        <div v-if="canShare" class="detail__chat">
          <ion-button
            v-if="canReply"
            fill="outline"
            size="small"
            :disabled="openingChat"
            @click="replyInChat"
          >
            <ion-icon slot="start" :icon="arrowUndoOutline" />
            Reply in chat
          </ion-button>
          <ion-button fill="outline" size="small" :disabled="openingChat" @click="forwardToChat">
            <ion-icon slot="start" :icon="arrowRedoOutline" />
            Forward to chat
          </ion-button>
        </div>
        <div class="detail__times">
          <span>Delivered {{ formattedDeliveredAt }}</span>
          <span v-if="notification.readAt">Read {{ formattedReadAt }}</span>
        </div>
      </article>

      <div v-if="payloadEntries.length" class="cp-panel">
        <ion-list lines="full">
          <ion-list-header>Payload</ion-list-header>
          <ion-item v-for="[key, value] in payloadEntries" :key="key">
            <ion-label>
              <h3>{{ key }}</h3>
              <p>{{ formatValue(value) }}</p>
            </ion-label>
          </ion-item>
        </ion-list>
      </div>

      <ion-toast
        :is-open="Boolean(toastMessage)"
        :message="toastMessage ?? ''"
        color="danger"
        duration="3000"
        @didDismiss="toastMessage = null"
      />
    </ion-content>

    <ion-content v-else>
      <div class="cp-empty">
        <h2>Notification not found</h2>
        <p>It may have been cleared from this device.</p>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { arrowRedoOutline, arrowUndoOutline } from 'ionicons/icons'
import { useSettings } from '@/composables/useSettings'
import { describeRequestFailure, openDirectChat } from '@/services/api'
import { useChatStore } from '@/stores/chats'
import { openInAppBrowser } from '@/services/browser'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonTitle,
  IonToast,
  IonToolbar,
} from '@ionic/vue'
import { notificationSenderName, useNotificationStore } from '@/stores/notifications'
import { extractMediaUrl } from '@/services/media'

const HIDDEN_PAYLOAD_KEYS = new Set(['url', 'url_label', 'sender_id', 'sender_name'])

const route = useRoute()
const router = useRouter()
const store = useNotificationStore()
const chatStore = useChatStore()
const { settings } = useSettings()
const openingChat = ref(false)
const toastMessage = ref<string | null>(null)

const notification = computed(() =>
  store.findByRouteId(String(route.params.id)),
)

const mediaUrl = computed(() => extractMediaUrl(notification.value?.payload))

const senderName = computed(() => notificationSenderName(notification.value?.payload))

/** Company the notification was sent in; chats about it must be in the same company. */
const chatCompany = computed(() => {
  const companies = settings.value?.companies ?? []
  const slug = notification.value?.companySlug

  return (
    companies.find((company) => company.slug === slug) ??
    companies.find((company) => company.id === notification.value?.companyId) ??
    (companies.length === 1 ? companies[0] : undefined)
  )
})

const canShare = computed(
  () => Boolean(chatCompany.value) && notification.value?.pushNotificationId != null,
)

const senderId = computed((): number | null => {
  const value = Number(notification.value?.payload?.sender_id)

  return Number.isFinite(value) && value > 0 ? value : null
})

/** Only messages from a colleague can be answered; system notifications have no sender. */
const canReply = computed(
  () => canShare.value && senderId.value !== null && senderId.value !== settings.value?.userId,
)

async function replyInChat(): Promise<void> {
  const company = chatCompany.value

  if (!settings.value || !company || senderId.value === null || !notification.value) {
    return
  }

  openingChat.value = true

  try {
    const chat = chatStore.upsert(
      await openDirectChat(settings.value, company.slug, senderId.value),
      company.slug,
      company.name,
    )

    await router.push({
      path: `/tabs/chats/${encodeURIComponent(company.slug)}/${chat.id}`,
      query: { attach: String(notification.value.pushNotificationId), kind: 'reply' },
    })
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  } finally {
    openingChat.value = false
  }
}

async function forwardToChat(): Promise<void> {
  if (!chatCompany.value || !notification.value) {
    return
  }

  await router.push({
    path: '/tabs/chats',
    query: {
      attach: String(notification.value.pushNotificationId),
      company: chatCompany.value.slug,
    },
  })
}

const externalUrl = computed((): string | null => {
  const value = notification.value?.payload?.url

  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()

  if (!trimmed.startsWith('https://')) {
    return null
  }

  try {
    return new URL(trimmed).toString()
  } catch {
    return null
  }
})

const urlLabel = computed(() => {
  const value = notification.value?.payload?.url_label

  if (typeof value === 'string' && value.trim() !== '') {
    return value.trim()
  }

  return 'Open link'
})

const payloadEntries = computed(() =>
  Object.entries(notification.value?.payload ?? {}).filter(
    ([key]) => !HIDDEN_PAYLOAD_KEYS.has(key),
  ),
)

const formattedDeliveredAt = computed(() => {
  if (!notification.value) {
    return ''
  }

  return new Date(notification.value.deliveredAt).toLocaleString()
})

const formattedReadAt = computed(() => {
  if (!notification.value?.readAt) {
    return ''
  }

  return new Date(notification.value.readAt).toLocaleString()
})

function formatValue(value: unknown): string {
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

async function openExternalUrl(): Promise<void> {
  const url = externalUrl.value

  if (!url) {
    return
  }

  await openInAppBrowser(url)
}
</script>

<style scoped>
.detail {
  margin: 0.85rem 1rem 1rem;
  padding: 1.35rem 1.2rem 1.25rem;
  border-radius: var(--cp-radius);
  background: var(--cp-surface);
  border: 1px solid var(--cp-border);
}

.detail__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.85rem;
  color: var(--ion-color-medium);
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.channel {
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ion-color-primary) 16%, transparent);
  color: var(--ion-color-primary);
}

.detail h1 {
  margin: 0 0 0.75rem;
  font-size: 1.55rem;
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.2;
}

.detail__sender {
  margin: -0.35rem 0 0.85rem;
  color: var(--ion-color-medium);
  font-size: 0.9rem;
  font-weight: 550;
}

.notification-media {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: 160px;
  margin: 0 0 1rem;
  border-radius: calc(var(--cp-radius) - 4px);
  object-fit: contain;
}

.detail__body {
  margin: 0 0 1rem;
  color: var(--cp-ink-soft);
  font-size: 1.02rem;
  line-height: 1.55;
}

.detail__link {
  margin: 0 0 1rem;
}

.detail__chat {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0 0 1rem;
}

.detail__times {
  display: grid;
  gap: 0.25rem;
  color: var(--ion-color-medium);
  font-size: 0.82rem;
}
</style>
