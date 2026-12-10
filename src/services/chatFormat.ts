import type { ChatMessageItem } from '@/types/chat'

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
