/** 20 characters from an unambiguous alphabet, with letters and digits, from the browser's CSPRNG. */
export function generatePassword(length = 20): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_.'
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint32Array(length))
    const out = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
    if (/[a-z]/.test(out) && /[A-Z]/.test(out) && /\d/.test(out)) return out
  }
}
