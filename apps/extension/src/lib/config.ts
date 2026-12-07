export const CONFIG = {
  SERVER_URL: 'https://watch.somniread.com',
  JOIN_BASE_URL: 'https://watch.somniread.com/join',
} as const

export async function getConfiguredServerUrl(): Promise<string> {
  return new Promise((resolve) => {
    chrome.storage.local.get(['serverUrl'], (data) => {
      const raw = (data?.serverUrl as string | undefined)?.trim()
      resolve(raw ? raw.replace(/\/+$/, '') : CONFIG.SERVER_URL)
    })
  })
}
