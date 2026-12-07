export const CONFIG = {
  SERVER_URL: 'https://cinemasync-mkcl.onrender.com',
  JOIN_BASE_URL: 'https://our-cinema-sa.web.app/join',
} as const

export async function getConfiguredServerUrl(): Promise<string> {
  return new Promise((resolve) => {
    chrome.storage.local.get(['serverUrl'], (data) => {
      const raw = (data?.serverUrl as string | undefined)?.trim()
      resolve(raw ? raw.replace(/\/+$/, '') : CONFIG.SERVER_URL)
    })
  })
}
