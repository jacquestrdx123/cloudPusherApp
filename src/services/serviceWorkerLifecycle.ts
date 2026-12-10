/**
 * Service worker lifecycle rules shared by the page and the worker itself.
 *
 * The service worker exists for the browser build (web push and offline
 * caching). Inside the installed Android/iOS app it must not run: it keeps its
 * own copy of the screens, so after a store update the app would keep showing
 * the previous version until a later launch.
 */

type LocationLike = { origin: string; protocol: string }

type CacheStorageLike = {
  keys(): Promise<string[]>
  delete(name: string): Promise<boolean>
}

type RegistrationLike = { unregister(): Promise<boolean> }

type ServiceWorkerContainerLike = {
  getRegistrations(): Promise<readonly RegistrationLike[]>
}

type WindowClientLike = { url: string; navigate?: (url: string) => Promise<unknown> }

type RetiringWorkerScope = {
  caches: CacheStorageLike
  registration: RegistrationLike
  clients: {
    claim(): Promise<void>
    matchAll(options: { type: 'window' }): Promise<readonly WindowClientLike[]>
  }
}

/** Capacitor serves the bundled app from these origins (see capacitor.config.ts). */
export function isNativeShellLocation(location: LocationLike): boolean {
  return location.protocol === 'capacitor:' || location.origin === 'https://localhost'
}

async function deleteAllCaches(caches: CacheStorageLike): Promise<void> {
  const names = await caches.keys()

  await Promise.all(names.map((name) => caches.delete(name)))
}

/**
 * Run by the worker when it finds itself inside the native app: drop the saved
 * screens, unregister, and reload any open page so it loads the files that
 * shipped with the installed version.
 */
export async function retireServiceWorker(scope: RetiringWorkerScope): Promise<void> {
  await scope.clients.claim()
  await deleteAllCaches(scope.caches)
  await scope.registration.unregister()

  const clients = await scope.clients.matchAll({ type: 'window' })

  await Promise.all(
    clients.map(async (client) => {
      try {
        await client.navigate?.(client.url)
      } catch {
        // The page could not be reloaded; it picks up the new files on its next launch.
      }
    }),
  )
}

/** Run by the page inside the native app: remove any worker left by an older version. */
export async function removeServiceWorkers(
  container: ServiceWorkerContainerLike,
  caches: CacheStorageLike | undefined,
): Promise<void> {
  const registrations = await container.getRegistrations()

  await Promise.all(registrations.map((registration) => registration.unregister()))

  if (caches) {
    await deleteAllCaches(caches)
  }
}
