<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/tabs/chats" text="" />
        </ion-buttons>
        <ion-title>
          {{ title }}
          <span v-if="subtitle" class="conv-subtitle">{{ subtitle }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content ref="contentRef" class="conv">
      <div v-if="loading && messages.length === 0" class="conv-state">
        <ion-spinner name="crescent" color="primary" />
      </div>

      <p v-else-if="loadError && messages.length === 0" class="conv-state">{{ loadError }}</p>

      <p v-else-if="messages.length === 0" class="conv-state">
        No messages yet. Say hello.
      </p>

      <div v-else class="conv-list">
        <ion-button
          v-if="hasEarlier"
          fill="clear"
          size="small"
          class="conv-earlier"
          :disabled="loadingEarlier"
          @click="loadEarlier"
        >
          Load earlier messages
        </ion-button>

        <div
          v-for="message in messages"
          :key="message.id"
          class="bubble-row"
          :class="{ 'bubble-row--mine': message.is_mine }"
        >
          <div
            class="bubble"
            :class="{ 'bubble--mine': message.is_mine }"
            @click="message.is_mine ? openInfo(message) : undefined"
          >
            <p v-if="isGroup && !message.is_mine" class="bubble__sender">{{ message.sender.name }}</p>
            <button
              v-if="message.context"
              type="button"
              class="quote"
              @click.stop="openQuotedNotification(message)"
            >
              <span class="quote__label">
                <ion-icon :icon="notificationsOutline" aria-hidden="true" />
                {{ contextLabel(message.context.kind) }}
              </span>
              <span class="quote__title">{{ message.context.title }}</span>
              <span v-if="message.context.body" class="quote__body">{{ message.context.body }}</span>
            </button>
            <p v-if="message.body" class="bubble__body">{{ message.body }}</p>
            <p class="bubble__meta">
              {{ formatChatTime(message.created_at) }}
              <chat-ticks v-if="message.is_mine && message.status" :status="message.status" />
            </p>
          </div>
        </div>
      </div>

      <ion-modal
        :is-open="pickerOpen"
        :initial-breakpoint="0.75"
        :breakpoints="[0, 0.75, 1]"
        @didDismiss="pickerOpen = false"
      >
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>Add a notification</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="pickerOpen = false">Close</ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content>
          <p v-if="pickable.length === 0" class="conv-state">
            No notifications from {{ companyName || 'this company' }} on this device yet.
          </p>
          <ion-list v-else lines="full">
            <ion-item
              v-for="item in pickable"
              :key="item.id"
              button
              :detail="false"
              @click="pickNotification(item)"
            >
              <ion-label>
                <h2>{{ item.title }}</h2>
                <p v-if="item.body">{{ item.body }}</p>
                <p class="conv-pick__time">{{ formatChatTime(item.deliveredAt) }}</p>
              </ion-label>
            </ion-item>
          </ion-list>
        </ion-content>
      </ion-modal>

      <ion-modal
        :is-open="infoMessage !== null"
        :initial-breakpoint="0.5"
        :breakpoints="[0, 0.5, 1]"
        @didDismiss="infoMessage = null"
      >
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>Message info</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="infoMessage = null">Close</ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content>
          <div v-if="loadingInfo" class="conv-state">
            <ion-spinner name="crescent" color="primary" />
          </div>
          <p v-else-if="receipts.length === 0" class="conv-state">
            Nobody else was in this chat when the message was sent.
          </p>
          <ion-list v-else lines="full">
            <ion-item v-for="receipt in receipts" :key="receipt.user.id">
              <ion-label>
                <h2>{{ receipt.user.name }}</h2>
                <p>{{ receiptText(receipt) }}</p>
              </ion-label>
              <chat-ticks slot="end" :status="receiptStatus(receipt)" />
            </ion-item>
          </ion-list>
        </ion-content>
      </ion-modal>

      <ion-modal
        :is-open="sharedNotification !== null"
        :initial-breakpoint="0.75"
        :breakpoints="[0, 0.75, 1]"
        @didDismiss="sharedNotification = null"
      >
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>Shared notification</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="sharedNotification = null">Close</ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content>
          <article v-if="sharedNotification" class="shared">
            <h1>{{ sharedNotification.title }}</h1>
            <p v-if="sharedNotification.senderName" class="shared__sender">
              From {{ sharedNotification.senderName }}
            </p>
            <img
              v-if="sharedNotification.mediaUrl"
              class="shared__media"
              :src="sharedNotification.mediaUrl"
              alt=""
            />
            <p v-if="sharedNotification.body" class="shared__body">{{ sharedNotification.body }}</p>
            <ion-button
              v-if="sharedNotification.link"
              expand="block"
              class="shared__link"
              @click="openInAppBrowser(sharedNotification.link.url)"
            >
              {{ sharedNotification.link.label }}
            </ion-button>
            <p v-if="sharedNotification.sentAt" class="shared__time">
              Sent {{ new Date(sharedNotification.sentAt).toLocaleString() }}
            </p>
          </article>
        </ion-content>
      </ion-modal>

      <ion-toast
        :is-open="Boolean(toastMessage)"
        :message="toastMessage ?? ''"
        color="danger"
        duration="3000"
        @didDismiss="toastMessage = null"
      />
    </ion-content>

    <ion-footer class="ion-no-border">
      <div v-if="attachment" class="composer-quote">
        <div class="composer-quote__text">
          <span class="quote__label">
            <ion-icon :icon="notificationsOutline" aria-hidden="true" />
            {{ contextLabel(attachment.kind) }}
          </span>
          <span class="quote__title">{{ attachment.title }}</span>
        </div>
        <ion-button fill="clear" size="small" aria-label="Remove notification" @click="attachment = null">
          <ion-icon slot="icon-only" :icon="closeOutline" />
        </ion-button>
      </div>
      <div class="composer">
        <ion-button
          fill="clear"
          class="composer__attach"
          aria-label="Add a notification to this chat"
          @click="pickerOpen = true"
        >
          <ion-icon slot="icon-only" :icon="notificationsOutline" />
        </ion-button>
        <ion-textarea
          v-model="draft"
          class="composer__input"
          :rows="1"
          auto-grow
          :maxlength="4000"
          :placeholder="attachment ? 'Add a comment (optional)' : 'Message'"
          autocapitalize="sentences"
        />
        <ion-button
          class="composer__send"
          shape="round"
          aria-label="Send"
          :disabled="!canSend"
          @click="send"
        >
          <ion-icon slot="icon-only" :icon="paperPlaneOutline" />
        </ion-button>
      </div>
    </ion-footer>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonPage,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToast,
  IonToolbar,
  onIonViewDidEnter,
  onIonViewWillLeave,
} from '@ionic/vue'
import { closeOutline, notificationsOutline, paperPlaneOutline } from 'ionicons/icons'
import ChatTicks from '@/components/ChatTicks.vue'
import { useSettings } from '@/composables/useSettings'
import {
  describeRequestFailure,
  fetchChatMessages,
  fetchChatReceipts,
  markChatRead,
  sendChatMessage,
} from '@/services/api'
import { openInAppBrowser } from '@/services/browser'
import {
  contextLabel,
  formatChatTime,
  sharedNotificationView,
  type SharedNotificationView,
} from '@/services/chatFormat'
import { setActiveChat } from '@/services/push'
import { useChatStore } from '@/stores/chats'
import { useNotificationStore } from '@/stores/notifications'
import type {
  ChatAttachment,
  ChatContextKind,
  ChatMessageItem,
  ChatReceiptItem,
  ChatTickStatus,
} from '@/types/chat'
import type { ReceivedNotification } from '@/types/notification'

const PAGE_SIZE = 50
const POLL_INTERVAL_MS = 4000

const route = useRoute()
const router = useRouter()
const chatStore = useChatStore()
const notificationStore = useNotificationStore()
const { settings, hydrate } = useSettings()

const contentRef = ref<InstanceType<typeof IonContent> | null>(null)
const messages = ref<ChatMessageItem[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const hasEarlier = ref(false)
const loadingEarlier = ref(false)
const draft = ref('')
const sending = ref(false)
const attachment = ref<ChatAttachment | null>(null)
const pickerOpen = ref(false)
const infoMessage = ref<ChatMessageItem | null>(null)
const sharedNotification = ref<SharedNotificationView | null>(null)
const receipts = ref<ChatReceiptItem[]>([])
const loadingInfo = ref(false)
const toastMessage = ref<string | null>(null)

let pollTimer = 0

const companySlug = computed(() => String(route.params.company ?? ''))
const conversationId = computed(() => Number(route.params.id))
const conversation = computed(() => chatStore.find(companySlug.value, conversationId.value))
const isGroup = computed(() => conversation.value?.type === 'group')
const title = computed(() => conversation.value?.name ?? 'Chat')
const companyName = computed(
  () =>
    conversation.value?.companyName ??
    settings.value?.companies.find((company) => company.slug === companySlug.value)?.name ??
    '',
)

const subtitle = computed(() => {
  const count = conversation.value?.group?.users_count

  return isGroup.value && count !== undefined
    ? `${count} ${count === 1 ? 'member' : 'members'}`
    : ''
})

const canSend = computed(
  () => !sending.value && (draft.value.trim() !== '' || attachment.value !== null),
)

/** Notifications from this chat's company that the server knows about and can quote. */
const pickable = computed(() =>
  notificationStore.sortedItems.filter(
    (item) =>
      item.pushNotificationId !== null &&
      (item.companySlug === null || item.companySlug === companySlug.value),
  ),
)

function attachmentFrom(item: ReceivedNotification, kind: ChatContextKind): ChatAttachment | null {
  if (item.pushNotificationId === null) {
    return null
  }

  return {
    pushNotificationId: item.pushNotificationId,
    kind,
    title: item.title,
    body: item.body,
  }
}

/** Reply/Forward from the notification page arrive as `?attach=<push id>&kind=…`. */
async function consumeAttachQuery(): Promise<void> {
  const attachId = route.query.attach

  if (typeof attachId !== 'string' || attachId === '') {
    return
  }

  const kind: ChatContextKind = route.query.kind === 'reply' ? 'reply' : 'forward'
  const item = notificationStore.findByPushNotificationId(attachId)

  attachment.value = item
    ? attachmentFrom(item, kind)
    : { pushNotificationId: Number(attachId), kind, title: 'Notification', body: null }

  await router.replace({ path: route.path, query: {} })
}

function pickNotification(item: ReceivedNotification): void {
  attachment.value = attachmentFrom(item, 'reference')
  pickerOpen.value = false
}

async function scrollToBottom(): Promise<void> {
  await nextTick()
  await contentRef.value?.$el.scrollToBottom(200)
}

function mergeMessages(incoming: ChatMessageItem[]): boolean {
  const byId = new Map(messages.value.map((message) => [message.id, message]))
  const lastId = messages.value[messages.value.length - 1]?.id ?? 0

  for (const message of incoming) {
    byId.set(message.id, message)
  }

  messages.value = [...byId.values()].sort((a, b) => a.id - b.id)

  return (messages.value[messages.value.length - 1]?.id ?? 0) > lastId
}

/**
 * Fetch the newest page. It replaces what is on screen for those messages, so
 * the ticks on my own messages update as colleagues receive and read them.
 */
async function loadLatest(initial = false): Promise<void> {
  const current = settings.value ?? (await hydrate())

  if (!current.accessToken || !Number.isFinite(conversationId.value)) {
    return
  }

  if (initial) {
    loading.value = true
  }

  try {
    const latest = await fetchChatMessages(current, companySlug.value, conversationId.value)
    const unseenIncoming = latest.some(
      (message) => !message.is_mine && !messages.value.some((known) => known.id === message.id),
    )
    const grew = mergeMessages(latest)

    loadError.value = null

    if (initial) {
      hasEarlier.value = latest.length >= PAGE_SIZE
    }

    if (unseenIncoming || initial) {
      chatStore.clearUnread(companySlug.value, conversationId.value)
      void markChatRead(current, companySlug.value, conversationId.value).catch(() => undefined)
    }

    if (grew) {
      await scrollToBottom()
    }
  } catch (error) {
    if (initial) {
      loadError.value = describeRequestFailure(error)
    }
  } finally {
    loading.value = false
  }
}

async function loadEarlier(): Promise<void> {
  const firstId = messages.value[0]?.id

  if (!settings.value || firstId === undefined) {
    return
  }

  loadingEarlier.value = true

  try {
    const earlier = await fetchChatMessages(
      settings.value,
      companySlug.value,
      conversationId.value,
      firstId,
    )

    hasEarlier.value = earlier.length >= PAGE_SIZE
    mergeMessages(earlier)
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  } finally {
    loadingEarlier.value = false
  }
}

async function send(): Promise<void> {
  if (!settings.value || !canSend.value) {
    return
  }

  sending.value = true

  try {
    const message = await sendChatMessage(settings.value, companySlug.value, conversationId.value, {
      body: draft.value.trim(),
      push_notification_id: attachment.value?.pushNotificationId ?? null,
      context_kind: attachment.value?.kind ?? null,
    })

    draft.value = ''
    attachment.value = null
    mergeMessages([message])
    await scrollToBottom()
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  } finally {
    sending.value = false
  }
}

async function openInfo(message: ChatMessageItem): Promise<void> {
  if (!settings.value) {
    return
  }

  infoMessage.value = message
  receipts.value = []
  loadingInfo.value = true

  try {
    receipts.value = await fetchChatReceipts(
      settings.value,
      companySlug.value,
      conversationId.value,
      message.id,
    )
  } catch (error) {
    infoMessage.value = null
    toastMessage.value = describeRequestFailure(error)
  } finally {
    loadingInfo.value = false
  }
}

function receiptStatus(receipt: ChatReceiptItem): ChatTickStatus {
  if (receipt.read_at) {
    return 'read'
  }

  return receipt.delivered_at ? 'delivered' : 'sent'
}

function receiptText(receipt: ChatReceiptItem): string {
  if (receipt.read_at) {
    return `Read ${new Date(receipt.read_at).toLocaleString()}`
  }

  if (receipt.delivered_at) {
    return `Delivered ${new Date(receipt.delivered_at).toLocaleString()}`
  }

  return 'Sent, not delivered yet'
}

/**
 * Open a quoted notification: the full inbox entry when this person received
 * it, otherwise the copy that was shared into the chat.
 */
async function openQuotedNotification(message: ChatMessageItem): Promise<void> {
  if (!message.context) {
    return
  }

  const pushId = message.context.push_notification_id
  const item = pushId ? notificationStore.findByPushNotificationId(pushId) : undefined

  if (!item) {
    sharedNotification.value = sharedNotificationView(message.context)

    return
  }

  await router.push(`/tabs/inbox/${encodeURIComponent(item.id)}`)
}

onIonViewDidEnter(async () => {
  setActiveChat(conversationId.value)
  await notificationStore.hydrateFromCacheIfEmpty()
  await consumeAttachQuery()
  await loadLatest(true)

  if (!conversation.value && settings.value) {
    void chatStore.refresh(settings.value).catch(() => undefined)
  }

  window.clearInterval(pollTimer)
  pollTimer = window.setInterval(() => {
    if (!document.hidden) {
      void loadLatest()
    }
  }, POLL_INTERVAL_MS)
})

onIonViewWillLeave(() => {
  setActiveChat(null)
  window.clearInterval(pollTimer)
})
</script>

<style scoped>
.conv-subtitle {
  display: block;
  color: var(--ion-color-medium);
  font-size: 0.72rem;
  font-weight: 500;
}

.conv-state {
  display: flex;
  justify-content: center;
  padding: 2rem 1.25rem;
  color: var(--ion-color-medium);
  text-align: center;
}

.conv-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem 0.75rem 1rem;
}

.conv-earlier {
  align-self: center;
}

.bubble-row {
  display: flex;
}

.bubble-row--mine {
  justify-content: flex-end;
}

.bubble {
  max-width: 82%;
  padding: 0.5rem 0.7rem 0.35rem;
  border-radius: 1rem 1rem 1rem 0.3rem;
  background: var(--cp-surface);
  border: 1px solid var(--cp-border);
}

.bubble--mine {
  border-radius: 1rem 1rem 0.3rem 1rem;
  background: color-mix(in srgb, var(--ion-color-primary) 14%, var(--cp-surface));
  border-color: color-mix(in srgb, var(--ion-color-primary) 22%, transparent);
}

.bubble__sender {
  margin: 0 0 0.15rem;
  color: var(--ion-color-primary);
  font-size: 0.78rem;
  font-weight: 650;
}

.bubble__body {
  margin: 0;
  font-size: 0.98rem;
  line-height: 1.4;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.bubble__meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.25rem;
  margin: 0.15rem 0 0;
  color: var(--ion-color-medium);
  font-size: 0.7rem;
}

.shared {
  padding: 0.5rem 1.1rem 1.5rem;
}

.shared h1 {
  margin: 0 0 0.35rem;
  font-size: 1.3rem;
  font-weight: 700;
}

.shared__sender,
.shared__time {
  margin: 0 0 0.9rem;
  color: var(--ion-color-medium);
  font-size: 0.85rem;
}

.shared__media {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: 160px;
  margin: 0 0 1rem;
  border-radius: calc(var(--cp-radius) - 4px);
  object-fit: contain;
}

.shared__body {
  margin: 0 0 1rem;
  color: var(--cp-ink-soft);
  font-size: 1.02rem;
  line-height: 1.55;
  white-space: pre-wrap;
}

.shared__link {
  margin: 0 0 1rem;
}

.quote {
  display: grid;
  gap: 0.1rem;
  width: 100%;
  margin: 0 0 0.35rem;
  padding: 0.4rem 0.55rem;
  border: 0;
  border-left: 3px solid var(--ion-color-primary);
  border-radius: 0.4rem;
  background: color-mix(in srgb, var(--ion-color-primary) 8%, transparent);
  color: inherit;
  font: inherit;
  text-align: left;
}

.quote__label {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--ion-color-primary);
  font-size: 0.7rem;
  font-weight: 650;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.quote__title {
  font-size: 0.9rem;
  font-weight: 650;
}

.quote__body {
  display: -webkit-box;
  overflow: hidden;
  color: var(--cp-ink-soft);
  font-size: 0.84rem;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.conv-pick__time {
  color: var(--ion-color-medium);
  font-size: 0.75rem;
}

.composer-quote {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.4rem 0.6rem 0;
  padding: 0.35rem 0.25rem 0.35rem 0.6rem;
  border-left: 3px solid var(--ion-color-primary);
  border-radius: 0.4rem;
  background: color-mix(in srgb, var(--ion-color-primary) 8%, transparent);
}

.composer-quote__text {
  display: grid;
  flex: 1;
  min-width: 0;
}

.composer-quote .quote__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer {
  display: flex;
  align-items: flex-end;
  gap: 0.25rem;
  padding: 0.4rem 0.5rem;
  background: var(--ion-background-color);
}

.composer__attach {
  --padding-start: 0.4rem;
  --padding-end: 0.4rem;
  margin: 0;
}

.composer__input {
  flex: 1;
  max-height: 8rem;
  --padding-start: 0.85rem;
  --padding-end: 0.85rem;
  --padding-top: 0.55rem;
  --padding-bottom: 0.55rem;
  border: 1px solid var(--cp-border);
  border-radius: 1.2rem;
  background: var(--cp-surface);
}

.composer__send {
  width: 2.6rem;
  height: 2.6rem;
  margin: 0;
  --padding-start: 0;
  --padding-end: 0;
}
</style>
