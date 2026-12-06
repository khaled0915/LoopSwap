export function normalizeEmail(email?: string | null) {
  return email?.trim().toLowerCase() ?? ''
}

export function isStudentEmail(email?: string | null) {
  return /^[^@\s]+@student\.aiub\.edu$/.test(normalizeEmail(email))
}
