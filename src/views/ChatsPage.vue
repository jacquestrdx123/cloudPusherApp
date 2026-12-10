<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons v-if="attachId" slot="start">
          <ion-button @click="cancelForward">Cancel</ion-button>
        </ion-buttons>
        <ion-title>{{ attachId ? 'Forward to…' : 'Chats' }}</ion-title>
        <ion-buttons slot="end">
          <ion-button aria-label="New chat" @click="openPicker">
            <ion-icon slot="icon-only" :icon="createOutline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" @ionRefresh="handleRefresh">
        <ion-refresher-content />
      </ion-refresher>

      <p v-if="attachId" class="chats-hint">
        Choose a chat to share this notification in.
      </p>

      <div v-if="store.loading && !store.loaded" class="chats-state">
        <ion-spinner name="crescent" color="primary" />
      </div>

      <div v-else-if="chats.length === 0" class="cp-empty">
        <div class="cp-empty__icon">
          <ion-icon :icon="chatbubblesOutline" />
        </div>
        <h2>No chats yet</h2>
        <p>Start a chat with a colleague. Groups you belong to appear here automatically.</p>
        <ion-button @click="openPicker">New chat</ion-button>
      </div>

      <div v-else class="cp-panel">
        <ion-list lines="full">
          <ion-item
            v-for="chat in chats"
            :key="`${chat.companySlug}-${chat.id}`"
            button
            :detail="false"
            @click="openChat(chat)"
          >
            <div slot="start" class="chat-avatar" :class="{ 'chat-avatar--group': chat.type === 'group' }">
              <ion-icon :icon="chat.type === 'group' ? peopleOutline : personOutline" />
            </div>
            <ion-label>
              <div class="chat-row">
                <h2>{{ chat.name ?? 'Chat' }}</h2>
                <span v-if="chat.last_message_at" class="chat-row__time">
                  {{ formatChatTime(chat.last_message_at) }}
                </span>
              </div>
              <p v-if="multiCompany" class="chat-row__company">{{ chat.companyName }}</p>
              <p class="chat-row__preview">
                <template v-if="chat.last_message">
                  <chat-ticks
                    v-if="chat.last_message.is_mine && chat.last_message.status"
                    :status="chat.last_message.status"
                  />
                  <span v-else-if="chat.type === 'group'">{{ chat.last_message.sender.name }}: </span>
                  {{ previewText(chat.last_message) }}
                </template>
                <template v-else>
                  {{ chat.type === 'group' ? groupSubtitle(chat) : 'No messages yet' }}
                </template>
              </p>
            </ion-label>
            <ion-badge v-if="chat.unread_count" slot="end" color="primary">
              {{ chat.unread_count }}
            </ion-badge>
          </ion-item>
        </ion-list>
      </div>

      <ion-modal :is-open="pickerOpen" @didDismiss="pickerOpen = false">
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>New chat</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="pickerOpen = false">Close</ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content>
          <ion-item v-if="pickerCompanies.length > 1">
            <ion-select
              :value="pickerCompany"
              label="Company"
              label-placement="stacked"
              interface="popover"
              @ionChange="onPickerCompanyChange"
            >
              <ion-select-option
                v-for="company in pickerCompanies"
                :key="company.slug"
                :value="company.slug"
              >
                {{ company.name }}
              </ion-select-option>
            </ion-select>
          </ion-item>
          <ion-searchbar
            :value="search"
            :debounce="300"
            placeholder="Search colleagues"
            @ionInput="onSearch"
          />
          <div v-if="loadingMembers" class="chats-state">
            <ion-spinner name="crescent" color="primary" />
          </div>
          <p v-else-if="members.length === 0" class="chats-state">
            {{ search ? 'No colleagues match your search.' : 'No colleagues found in this company.' }}
          </p>
          <ion-list v-else lines="full">
            <ion-item
              v-for="member in members"
              :key="member.id"
              button
              :detail="false"
              :disabled="opening"
              @click="startDirectChat(member)"
            >
              <ion-label>
                <h2>{{ member.name }}</h2>
                <p>{{ member.phone || member.email }}</p>
              </ion-label>
            </ion-item>
          </ion-list>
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
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToast,
  IonToolbar,
  onIonViewWillEnter,
  type RefresherCustomEvent,
} from '@ionic/vue'
import {
  chatbubblesOutline,
  createOutline,
  peopleOutline,
  personOutline,
} from 'ionicons/icons'
import ChatTicks from '@/components/ChatTicks.vue'
import { useSettings } from '@/composables/useSettings'
import { describeRequestFailure, fetchCompanyMembers, openDirectChat } from '@/services/api'
import { formatChatTime, previewText } from '@/services/chatFormat'
import { useChatStore } from '@/stores/chats'
import type { ChatConversation } from '@/types/chat'
import type { CompanyMemberItem } from '@/types/notification'

const route = useRoute()
const router = useRouter()
const store = useChatStore()
const { settings, hydrate } = useSettings()

const pickerOpen = ref(false)
const pickerCompany = ref('')
const search = ref('')
const members = ref<CompanyMemberItem[]>([])
const loadingMembers = ref(false)
const opening = ref(false)
const toastMessage = ref<string | null>(null)

/** Forward mode: a notification from the inbox is waiting to be shared into a chat. */
const attachId = computed(() => queryString(route.query.attach))
const attachCompany = computed(() => queryString(route.query.company))

const companies = computed(() => settings.value?.companies ?? [])
const multiCompany = computed(() => companies.value.length > 1)

/** A notification can only be shared inside the company it was sent in. */
const pickerCompanies = computed(() =>
  attachCompany.value
    ? companies.value.filter((company) => company.slug === attachCompany.value)
    : companies.value,
)

const chats = computed(() =>
  attachCompany.value
    ? store.sorted.filter((chat) => chat.companySlug === attachCompany.value)
    : store.sorted,
)

function queryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function groupSubtitle(chat: ChatConversation): string {
  const count = chat.group?.users_count ?? 0

  return `${count} ${count === 1 ? 'member' : 'members'}`
}

function conversationRoute(chat: { companySlug: string; id: number }) {
  return {
    path: `/tabs/chats/${encodeURIComponent(chat.companySlug)}/${chat.id}`,
    query: attachId.value ? { attach: attachId.value, kind: 'forward' } : {},
  }
}

async function openChat(chat: ChatConversation): Promise<void> {
  const target = conversationRoute(chat)

  if (attachId.value) {
    // Leave forward mode behind so Back from the chat returns to a normal list.
    await router.replace('/tabs/chats')
  }

  await router.push(target)
}

async function cancelForward(): Promise<void> {
  await router.replace('/tabs/chats')
}

async function refresh(): Promise<void> {
  const current = settings.value ?? (await hydrate())

  try {
    await store.refresh(current)
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  }
}

async function handleRefresh(event: RefresherCustomEvent): Promise<void> {
  await refresh()
  event.target.complete()
}

async function loadMembers(): Promise<void> {
  if (!settings.value || !pickerCompany.value) {
    return
  }

  loadingMembers.value = true

  try {
    const response = await fetchCompanyMembers(settings.value, pickerCompany.value, search.value)

    members.value = response.data.filter((member) => member.id !== settings.value?.userId)
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  } finally {
    loadingMembers.value = false
  }
}

function openPicker(): void {
  const preferred = settings.value?.activeCompanySlug ?? ''

  pickerCompany.value = pickerCompanies.value.some((company) => company.slug === preferred)
    ? preferred
    : (pickerCompanies.value[0]?.slug ?? '')
  search.value = ''
  pickerOpen.value = true
  void loadMembers()
}

function onPickerCompanyChange(event: CustomEvent): void {
  pickerCompany.value = String(event.detail.value)
  void loadMembers()
}

function onSearch(event: CustomEvent): void {
  search.value = String(event.detail.value ?? '')
  void loadMembers()
}

async function startDirectChat(member: CompanyMemberItem): Promise<void> {
  if (!settings.value) {
    return
  }

  opening.value = true

  try {
    const slug = pickerCompany.value
    const companyName = companies.value.find((company) => company.slug === slug)?.name ?? ''
    const chat = store.upsert(await openDirectChat(settings.value, slug, member.id), slug, companyName)

    pickerOpen.value = false
    await openChat(chat)
  } catch (error) {
    toastMessage.value = describeRequestFailure(error)
  } finally {
    opening.value = false
  }
}

onIonViewWillEnter(() => {
  void refresh()
})
</script>

<style scoped>
.chats-hint {
  margin: 0.85rem 1.2rem 0;
  color: var(--ion-color-medium);
  font-size: 0.9rem;
}

.chats-state {
  display: flex;
  justify-content: center;
  padding: 1.5rem 1rem;
  color: var(--ion-color-medium);
  text-align: center;
}

.chat-avatar {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
  color: var(--ion-color-primary);
  font-size: 1.2rem;
}

.chat-avatar--group {
  background: color-mix(in srgb, var(--ion-color-tertiary, var(--ion-color-primary)) 16%, transparent);
}

.chat-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.chat-row h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-row__time {
  flex: none;
  color: var(--ion-color-medium);
  font-size: 0.75rem;
}

.chat-row__company {
  margin: 0.1rem 0 0;
  color: var(--ion-color-medium);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.chat-row__preview {
  margin: 0.15rem 0 0;
  color: var(--cp-ink-soft);
  font-size: 0.88rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
