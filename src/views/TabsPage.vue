<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="inbox" href="/tabs/inbox">
          <ion-icon :icon="notificationsOutline" />
          <ion-label>Inbox</ion-label>
          <ion-badge v-if="store.unreadCount" color="primary">{{ store.unreadCount }}</ion-badge>
        </ion-tab-button>
        <ion-tab-button tab="chats" href="/tabs/chats">
          <ion-icon :icon="chatbubblesOutline" />
          <ion-label>Chats</ion-label>
          <ion-badge v-if="chats.unreadCount" color="primary">{{ chats.unreadCount }}</ion-badge>
        </ion-tab-button>
        <ion-tab-button tab="compose" href="/tabs/compose">
          <ion-icon :icon="paperPlaneOutline" />
          <ion-label>Push</ion-label>
        </ion-tab-button>
        <ion-tab-button v-if="isCompanyAdmin" tab="approvals" href="/tabs/approvals">
          <ion-icon :icon="checkmarkCircleOutline" />
          <ion-label>Approvals</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="settings" href="/tabs/settings">
          <ion-icon :icon="settingsOutline" />
          <ion-label>Settings</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import {
  IonBadge,
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/vue'
import {
  chatbubblesOutline,
  checkmarkCircleOutline,
  notificationsOutline,
  paperPlaneOutline,
  settingsOutline,
} from 'ionicons/icons'
import { useSettings } from '@/composables/useSettings'
import { setChatPushHandlers, type PushPayload } from '@/services/push'
import { useChatStore } from '@/stores/chats'
import { useNotificationStore } from '@/stores/notifications'

const router = useRouter()
const store = useNotificationStore()
const chats = useChatStore()
const { settings, hydrate } = useSettings()
const listeners: PluginListenerHandle[] = []

const isCompanyAdmin = computed(() => Boolean(settings.value?.isCompanyAdmin))

/** Reloading the chat list also confirms delivery to the senders (second tick). */
async function refreshChats(): Promise<void> {
  if (!settings.value) {
    return
  }

  try {
    await chats.refresh(settings.value)
  } catch {
    // The Chats tab shows the error; the badge simply keeps its last value.
  }
}

async function openChatFromPush(data: Record<string, unknown>): Promise<void> {
  if (!data.company_slug || !data.conversation_id) {
    await router.push('/tabs/chats')

    return
  }

  await router.push(
    `/tabs/chats/${encodeURIComponent(String(data.company_slug))}/${encodeURIComponent(String(data.conversation_id))}`,
  )
}

onMounted(async () => {
  await hydrate()

  setChatPushHandlers(
    () => refreshChats(),
    (payload: PushPayload) => openChatFromPush(payload.data),
  )

  void refreshChats()

  if (Capacitor.isNativePlatform()) {
    listeners.push(
      await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void refreshChats()
        }
      }),
      // Banner shown for a chat push that arrived while the app was open.
      await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
        const data = (action.notification.extra ?? {}) as Record<string, unknown>

        if (data.type === 'chat') {
          void openChatFromPush(data)
        }
      }),
    )
  } else {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
})

function onVisibilityChange(): void {
  if (!document.hidden) {
    void refreshChats()
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  listeners.forEach((listener) => void listener.remove())
})
</script>
