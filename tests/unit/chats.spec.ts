import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  fetchChatReceipts,
  fetchChats,
  markChatRead,
  openDirectChat,
  sendChatMessage,
} from '@/services/api'
import {
  contextLabel,
  formatChatTime,
  previewText,
  sharedNotificationView,
} from '@/services/chatFormat'
import { sortConversations, useChatStore } from '@/stores/chats'
import type { ChatConversation, ChatConversationItem, ChatMessageItem } from '@/types/chat'
import type { AppSettings } from '@/types/notification'

const settings = {
  accessToken: 'token',
  companies: [
    { id: 1, name: 'Acme', slug: 'acme', is_company_admin: false },
    { id: 2, name: 'Beta', slug: 'beta', is_company_admin: false },
  ],
} as AppSettings

function makeMessage(overrides: Partial<ChatMessageItem> = {}): ChatMessageItem {
  return {
    id: 1,
    conversation_id: 7,
    body: 'Hello',
    sender: { id: 2, name: 'Thabo' },
    is_mine: false,
    status: null,
    context: null,
    created_at: '2026-12-10T08:00:00Z',
    ...overrides,
  }
}

function makeChat(overrides: Partial<ChatConversationItem> = {}): ChatConversationItem {
  return {
    id: 7,
    type: 'direct',
    name: 'Thabo',
    user: { id: 2, name: 'Thabo' },
    group: null,
    unread_count: 0,
    last_message: null,
    last_message_at: null,
    ...overrides,
  }
}

function stubJson(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(status === 204 ? null : JSON.stringify(body), { status }))

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('chat api', () => {
  test('opens a direct chat with a colleague', async () => {
    const fetchMock = stubJson({ data: makeChat() })

    await expect(openDirectChat(settings, 'acme', 2)).resolves.toMatchObject({ id: 7 })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/acme\/chats\/direct$/)
    expect(JSON.parse(String(init.body))).toEqual({ user_id: 2 })
  })

  test('sends a message that quotes a notification', async () => {
    const fetchMock = stubJson({ data: makeMessage({ is_mine: true, status: 'sent' }) }, 201)

    await sendChatMessage(settings, 'acme', 7, {
      body: 'See this',
      push_notification_id: 55,
      context_kind: 'forward',
    })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/acme\/chats\/7\/messages$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      body: 'See this',
      push_notification_id: 55,
      context_kind: 'forward',
    })
  })

  test('marks a chat read and loads who read a message', async () => {
    const readMock = stubJson(null, 204)

    await markChatRead(settings, 'acme', 7)
    expect((readMock.mock.calls[0] as unknown as [string])[0]).toMatch(/\/chats\/7\/read$/)

    const receiptsMock = stubJson({
      data: [{ user: { id: 2, name: 'Thabo' }, delivered_at: null, read_at: null }],
    })

    await expect(fetchChatReceipts(settings, 'acme', 7, 9)).resolves.toHaveLength(1)
    expect((receiptsMock.mock.calls[0] as unknown as [string])[0]).toMatch(
      /\/chats\/7\/messages\/9\/receipts$/,
    )
  })

  test('lists chats for a company', async () => {
    stubJson({ data: [makeChat()] })

    await expect(fetchChats(settings, 'acme')).resolves.toHaveLength(1)
  })
})

describe('chat store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  test('loads every company and totals the unread badge', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        new Response(
          JSON.stringify({
            data: url.includes('/acme/')
              ? [makeChat({ id: 1, unread_count: 2 })]
              : [makeChat({ id: 1, unread_count: 3, name: 'Drivers', type: 'group' })],
          }),
        ),
      ),
    )

    const store = useChatStore()
    await store.refresh(settings)

    expect(store.conversations).toHaveLength(2)
    expect(store.unreadCount).toBe(5)
    expect(store.find('beta', 1)?.companyName).toBe('Beta')

    store.clearUnread('acme', 1)
    expect(store.unreadCount).toBe(3)
  })

  test('upserts a newly opened chat without duplicating it', () => {
    const store = useChatStore()

    store.upsert(makeChat(), 'acme', 'Acme')
    store.upsert(makeChat({ unread_count: 4 }), 'acme', 'Acme')

    expect(store.conversations).toHaveLength(1)
    expect(store.conversations[0].unread_count).toBe(4)
  })

  test('sorts by latest message, then chats without messages by name', () => {
    const chats = [
      { ...makeChat({ id: 1, name: 'Zed' }), companySlug: 'acme', companyName: 'Acme' },
      { ...makeChat({ id: 2, name: 'Old', last_message_at: '2026-12-01T08:00:00Z' }), companySlug: 'acme', companyName: 'Acme' },
      { ...makeChat({ id: 3, name: 'New', last_message_at: '2026-12-09T08:00:00Z' }), companySlug: 'acme', companyName: 'Acme' },
      { ...makeChat({ id: 4, name: 'Abe' }), companySlug: 'acme', companyName: 'Acme' },
    ] as ChatConversation[]

    expect(sortConversations(chats).map((chat) => chat.name)).toEqual(['New', 'Old', 'Abe', 'Zed'])
  })
})

describe('chat formatting', () => {
  test('previews the quoted notification when a message has no text', () => {
    expect(previewText(makeMessage())).toBe('Hello')
    expect(
      previewText(
        makeMessage({
          body: '',
          context: { kind: 'reference', push_notification_id: 5, title: 'Depot closed', body: null },
        }),
      ),
    ).toBe('Notification: Depot closed')
  })

  test('labels the kind of quote', () => {
    expect(contextLabel('reply')).toMatch(/Replying/)
    expect(contextLabel('forward')).toMatch(/Forwarded/)
    expect(contextLabel('reference')).toBe('Notification')
  })

  test('shows a time for today and a date for older messages', () => {
    const now = new Date('2026-12-10T15:00:00')

    expect(formatChatTime('2026-12-10T09:30:00', now)).toMatch(/9.30|09.30/)
    expect(formatChatTime('2026-12-01T09:30:00', now)).toMatch(/1/)
    expect(formatChatTime('2026-12-01T09:30:00', now)).not.toMatch(/30/)
  })
})

describe('sharedNotificationView', () => {
  it('gives a chat member the picture, link and sender of a notification they never received', () => {
    const view = sharedNotificationView({
      kind: 'forward',
      push_notification_id: 9,
      title: 'New price list',
      body: 'Effective Monday.',
      payload: {
        image: 'https://example.com/prices.png',
        url: 'https://example.com/prices',
        url_label: 'View prices',
        sender_name: 'Lerato',
      },
      sent_at: '2026-12-10T10:00:00.000000Z',
    })

    expect(view).toEqual({
      title: 'New price list',
      body: 'Effective Monday.',
      senderName: 'Lerato',
      mediaUrl: 'https://example.com/prices.png',
      link: { url: 'https://example.com/prices', label: 'View prices' },
      sentAt: '2026-12-10T10:00:00.000000Z',
    })
  })

  it('still opens with the quoted title and body when the server sent no details', () => {
    const view = sharedNotificationView({
      kind: 'reference',
      push_notification_id: null,
      title: 'xvwbtq',
      body: null,
    })

    expect(view).toEqual({
      title: 'xvwbtq',
      body: '',
      senderName: null,
      mediaUrl: null,
      link: null,
      sentAt: null,
    })
  })

  it('ignores links that are not https', () => {
    const view = sharedNotificationView({
      kind: 'forward',
      push_notification_id: 1,
      title: 'T',
      body: 'B',
      payload: { url: 'javascript:alert(1)' },
    })

    expect(view.link).toBeNull()
  })
})
