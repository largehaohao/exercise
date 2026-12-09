import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'

// jsdom under this Node version has throwing localStorage accessors; install a minimal in-memory stub.
function createStorageStub(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      const value = store.get(String(key))
      return value === undefined ? null : value
    },
    key(index: number) {
      const keys = Array.from(store.keys())
      return index >= 0 && index < keys.length ? keys[index] : null
    },
    removeItem(key: string) {
      store.delete(String(key))
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value))
    },
  }
}

function installStorageStub(name: 'localStorage' | 'sessionStorage') {
  let working = false
  try {
    working = Boolean((globalThis as Record<string, unknown>)[name])
  } catch {
    working = false
  }
  if (!working) {
    Object.defineProperty(globalThis, name, {
      value: createStorageStub(),
      configurable: true,
      enumerable: true,
    })
  }
}

installStorageStub('localStorage')
installStorageStub('sessionStorage')
