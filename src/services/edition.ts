import { isEdition, type Edition } from '../../shared/editions'
export function preference(): Edition {
  try {
    const value = localStorage.getItem('study-edition') || ''
    if (isEdition(value)) return value
  } catch {
    /* storage disabled */
  }
  return 'ESV'
}
export function remember(value: Edition) {
  try {
    localStorage.setItem('study-edition', value)
  } catch {
    /* in memory only */
  }
}

// Report a displayed passage without granting third-party scripts access to personal studies.
const session = crypto.randomUUID()
function deviceId() {
  try {
    const id = localStorage.getItem('bible-device') || crypto.randomUUID()
    localStorage.setItem('bible-device', id)
    return id
  } catch {
    return session
  }
}
export function reportView(token: string) {
  const args = new URLSearchParams({ t: token, dId: deviceId(), sId: session })
  void fetch('https://fums.api.bible/f3?' + args, {
    mode: 'no-cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  }).catch(() => {})
}
