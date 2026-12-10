import { extractMediaUrl } from '@/services/media'
import { notificationSenderName } from '@/stores/notifications'
import type { ChatMessageContext, ChatMessageItem } from '@/types/chat'

/** What the chat shows when a member opens a notification that was shared with them. */
export interface SharedNotificationView {
  title: string
  body: string
  senderName: string | null
  mediaUrl: string | null
  link: { url: string; label: string } | null
  sentAt: string | null
}

/** Time for today's messages, otherwise a short date. */
export function formatChatTime(iso: string, now = new Date()): string {
  const date = new Date(iso)

  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }

  return date.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

/** One-line summary of a message for the chat list. */
export function previewText(message: ChatMessageItem): string {
  if (message.body.trim() !== '') {
    return message.body
  }

  return message.context?.title ? `Notification: ${message.context.title}` : ''
}

export function contextLabel(kind: string): string {
  if (kind === 'reply') {
    return 'Replying to notification'
  }

  if (kind === 'forward') {
    return 'Forwarded notification'
  }

  return 'Notification'
}

function sharedLink(payload: Record<string, unknown>): SharedNotificationView['link'] {
  const value = payload.url

  if (typeof value !== 'string' || !value.trim().startsWith('https://')) {
    return null
  }

  try {
    const label = payload.url_label

    return {
      url: new URL(value.trim()).toString(),
      label: typeof label === 'string' && label.trim() !== '' ? label.trim() : 'Open link',
    }
  } catch {
    return null
  }
}

/**
 * Everything a chat member may see of a notification quoted in a message,
 * whether or not they received it themselves. Falls back to the quoted title
 * and body when the server sent no further details.
 */
export function sharedNotificationView(context: ChatMessageContext): SharedNotificationView {
  const payload = context.payload ?? {}

  return {
    title: context.title ?? 'Notification',
    body: context.body ?? '',
    senderName: notificationSenderName(payload),
    mediaUrl: extractMediaUrl(payload),
    link: sharedLink(payload),
    sentAt: context.sent_at ?? null,
  }
}
