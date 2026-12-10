import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const isNativePlatform = vi.fn(() => false)

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => isNativePlatform() },
}))

import { setUpServiceWorker } from '@/services/serviceWorker'

describe('setUpServiceWorker', () => {
  const register = vi.fn(async () => ({}))
  const unregister = vi.fn(async () => true)
  const getRegistrations = vi.fn(async () => [{ unregister }])

  beforeEach(() => {
    register.mockClear()
    unregister.mockClear()
    getRegistrations.mockClear()
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register, getRegistrations },
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    vi.restoreAllMocks()
  })

  /** Capture the page-load handlers the call adds, so each test fires only its own. */
  function captureLoadHandlers(): Array<() => void> {
    const handlers: Array<() => void> = []

    vi.spyOn(window, 'addEventListener').mockImplementation((type, handler) => {
      if (type === 'load' && typeof handler === 'function') {
        handlers.push(handler as () => void)
      }
    })

    return handlers
  }

  it('registers the service worker in a browser once the page has loaded', () => {
    isNativePlatform.mockReturnValue(false)

    const loadHandlers = captureLoadHandlers()

    setUpServiceWorker()
    expect(register).not.toHaveBeenCalled()

    loadHandlers.forEach((handler) => handler())

    expect(register).toHaveBeenCalledOnce()
    expect(getRegistrations).not.toHaveBeenCalled()
  })

  it('never registers inside the installed app and removes a leftover worker', async () => {
    isNativePlatform.mockReturnValue(true)

    const loadHandlers = captureLoadHandlers()

    setUpServiceWorker()
    await vi.waitFor(() => expect(unregister).toHaveBeenCalledOnce())

    expect(loadHandlers).toEqual([])
    expect(register).not.toHaveBeenCalled()
  })
})
