import { Capacitor } from '@capacitor/core'
import { removeServiceWorkers } from './serviceWorkerLifecycle'

/**
 * Register the service worker in the browser, and remove it inside the
 * installed Android/iOS app, where it would keep showing the screens of the
 * previously installed version after a store update.
 */
export function setUpServiceWorker(): void {
  if (!('serviceWorker' in navigator)) {
    return
  }

  if (Capacitor.isNativePlatform()) {
    void removeServiceWorkers(navigator.serviceWorker, window.caches).catch((error) => {
      console.warn('[sw] could not remove the service worker', error)
    })

    return
  }

  window.addEventListener('load', () => {
    const registration = import.meta.env.DEV
      ? navigator.serviceWorker.register('/dev-sw.js?dev-sw', { scope: '/', type: 'module' })
      : navigator.serviceWorker.register('/sw.js', { scope: '/' })

    registration.catch((error) => {
      console.warn('[sw] registration failed', error)
    })
  })
}
