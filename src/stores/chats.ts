import { defineStore } from 'pinia'
import { fetchChats } from '@/services/api'
import type { AppSettings } from '@/types/notification'
import type { ChatConversation, ChatConversationItem } from '@/types/chat'

export function sortConversations(items: ChatConversation[]): ChatConversation[] {
  return [...items].sort((a, b) => {
    const aTime = a.last_message_at ? new Date(a.last_message_at).getTime() : 0
    const bTime = b.last_message_at ? new Date(b.last_message_at).getTime() : 0

    return bTime - aTime || (a.name ?? '').localeCompare(b.name ?? '')
  })
}

export const useChatStore = defineStore('chats', {
  state: () => ({
    conversations: [] as ChatConversation[],
    loading: false,
    loaded: false,
    error: null as string | null,
  }),

  getters: {
    unreadCount: (state) =>
      state.conversations.reduce((total, chat) => total + chat.unread_count, 0),
    sorted: (state) => sortConversations(state.conversations),
  },

  actions: {
    find(companySlug: string, conversationId: number): ChatConversation | undefined {
      return this.conversations.find(
        (chat) => chat.companySlug === companySlug && chat.id === conversationId,
      )
    },

    /** Add or replace a conversation, e.g. a direct chat that was just opened. */
    upsert(item: ChatConversationItem, companySlug: string, companyName: string): ChatConversation {
      const conversation: ChatConversation = { ...item, companySlug, companyName }
      const index = this.conversations.findIndex(
        (chat) => chat.companySlug === companySlug && chat.id === item.id,
      )

      if (index >= 0) {
        this.conversations[index] = conversation
      } else {
        this.conversations.push(conversation)
      }

      return conversation
    },

    clearUnread(companySlug: string, conversationId: number): void {
      const chat = this.find(companySlug, conversationId)

      if (chat) {
        chat.unread_count = 0
      }
    },

    /**
     * Load the chat lists of every company the user belongs to. Fetching also
     * tells the server this device is online, which turns pending messages'
     * single tick into a double tick for their senders.
     */
    async refresh(settings: AppSettings): Promise<void> {
      if (!settings.accessToken || settings.companies.length === 0) {
        this.conversations = []

        return
      }

      this.loading = true
      this.error = null

      try {
        const lists = await Promise.all(
          settings.companies.map(async (company) =>
            (await fetchChats(settings, company.slug)).map(
              (item): ChatConversation => ({
                ...item,
                companySlug: company.slug,
                companyName: company.name,
              }),
            ),
          ),
        )

        this.conversations = lists.flat()
        this.loaded = true
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Could not load chats'
        throw error
      } finally {
        this.loading = false
      }
    },
  },
})
