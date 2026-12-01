export type ThemeMode = 'dark' | 'light'

const THEME_KEY = 'daily-training-theme'

export function getStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY)
    if (raw === 'light' || raw === 'dark') return raw
  } catch {
    // ignore private mode / non-browser storage errors
  }
  return 'dark'
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = mode
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) {
      meta.content = mode === 'light' ? '#F5F4F0' : '#0A0A0A'
    }
  }
  try {
    localStorage.setItem(THEME_KEY, mode)
  } catch {
    // ignore quota / private mode errors
  }
}
