import { describe, expect, it, vi } from 'vitest'
import {
  isNativeShellLocation,
  removeServiceWorkers,
  retireServiceWorker,
} from '@/services/serviceWorkerLifecycle'

function makeCaches(names: string[]) {
  const remaining = [...names]

  return {
    remaining,
    keys: vi.fn(async () => [...remaining]),
    delete: vi.fn(async (name: string) => {
      remaining.splice(remaining.indexOf(name), 1)

      return true
    }),
  }
}

describe('isNativeShellLocation', () => {
  it('recognises the Android and iOS app origins', () => {
    expect(isNativeShellLocation({ origin: 'https://localhost', protocol: 'https:' })).toBe(true)
    expect(isNativeShellLocation({ origin: 'capacitor://localhost', protocol: 'capacitor:' })).toBe(true)
  })

  it('treats browsers, the dev server and the preview server as web', () => {
    expect(isNativeShellLocation({ origin: 'https://app.example.com', protocol: 'https:' })).toBe(false)
    expect(isNativeShellLocation({ origin: 'http://localhost:5173', protocol: 'http:' })).toBe(false)
    expect(isNativeShellLocation({ origin: 'http://localhost:4173', protocol: 'http:' })).toBe(false)
    expect(isNativeShellLocation({ origin: 'https://localhost:8443', protocol: 'https:' })).toBe(false)
  })
})

describe('retireServiceWorker', () => {
  it('clears the saved screens, unregisters and reloads open pages, in that order', async () => {
    const calls: string[] = []
    const caches = makeCaches(['workbox-precache-v2', 'other'])
    const navigate = vi.fn(async () => {
      calls.push('navigate')
    })

    await retireServiceWorker({
      caches: {
        keys: caches.keys,
        delete: async (name) => {
          calls.push(`delete:${name}`)

          return caches.delete(name)
        },
      },
      registration: {
        unregister: async () => {
          calls.push('unregister')

          return true
        },
      },
      clients: {
        claim: async () => {
          calls.push('claim')
        },
        matchAll: async () => [{ url: 'https://localhost/tabs/inbox', navigate }],
      },
    })

    expect(caches.remaining).toEqual([])
    expect(navigate).toHaveBeenCalledWith('https://localhost/tabs/inbox')
    expect(calls).toEqual(['claim', 'delete:workbox-precache-v2', 'delete:other', 'unregister', 'navigate'])
  })

  it('still finishes when a page cannot be reloaded', async () => {
    const unregister = vi.fn(async () => true)

    await expect(
      retireServiceWorker({
        caches: makeCaches([]),
        registration: { unregister },
        clients: {
          claim: async () => undefined,
          matchAll: async () => [
            {
              url: 'https://localhost/',
              navigate: async () => {
                throw new TypeError('not controlled')
              },
            },
            { url: 'https://localhost/' },
          ],
        },
      }),
    ).resolves.toBeUndefined()

    expect(unregister).toHaveBeenCalledOnce()
  })
})

describe('removeServiceWorkers', () => {
  it('unregisters every worker and clears the saved screens', async () => {
    const first = { unregister: vi.fn(async () => true) }
    const second = { unregister: vi.fn(async () => true) }
    const caches = makeCaches(['workbox-precache-v2'])

    await removeServiceWorkers({ getRegistrations: async () => [first, second] }, caches)

    expect(first.unregister).toHaveBeenCalledOnce()
    expect(second.unregister).toHaveBeenCalledOnce()
    expect(caches.remaining).toEqual([])
  })

  it('works where the cache storage is unavailable', async () => {
    const registration = { unregister: vi.fn(async () => true) }

    await removeServiceWorkers({ getRegistrations: async () => [registration] }, undefined)

    expect(registration.unregister).toHaveBeenCalledOnce()
  })
})
