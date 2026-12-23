export function normalizeEmail(email?: string | null) {
  return email?.trim().toLowerCase() ?? ''
}

// Only decides whether the profile shows "AIUB email confirmed". It never grants access.
export function isAiubEmail(email?: string | null) {
  return /^[^@\s]+@student\.aiub\.edu$/.test(normalizeEmail(email))
}
