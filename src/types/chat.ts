export type ChatTickStatus = 'sent' | 'delivered' | 'read'

export type ChatContextKind = 'reply' | 'forward' | 'reference'

export interface ChatMessageContext {
  kind: ChatContextKind
  push_notification_id: number | null
  title: string | null
  body: string | null
  /** Data of the quoted notification (picture, link, sender); absent on older servers or once it is removed. */
  payload?: Record<string, unknown> | null
  /** When the quoted notification was sent. */
  sent_at?: string | null
}

export interface ChatMessageItem {
  id: number
  conversation_id: number
  body: string
  sender: { id: number; name: string }
  is_mine: boolean
  /** Tick state; only set on the signed-in user's own messages. */
  status: ChatTickStatus | null
  context: ChatMessageContext | null
  created_at: string
}

export interface ChatConversationItem {
  id: number
  type: 'direct' | 'group'
  name: string | null
  user: { id: number; name: string } | null
  group: { id: number; name: string; users_count: number } | null
  unread_count: number
  last_message: ChatMessageItem | null
  last_message_at: string | null
}

/** A conversation plus the company it was loaded from. */
export interface ChatConversation extends ChatConversationItem {
  companySlug: string
  companyName: string
}

export interface ChatReceiptItem {
  user: { id: number; name: string }
  delivered_at: string | null
  read_at: string | null
}

export interface ChatMessagePayload {
  body?: string
  push_notification_id?: number | null
  context_kind?: ChatContextKind | null
}

/** A push notification queued to be quoted in the next chat message. */
export interface ChatAttachment {
  pushNotificationId: number
  kind: ChatContextKind
  title: string
  body: string | null
}
