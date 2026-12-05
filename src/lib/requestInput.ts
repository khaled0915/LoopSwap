export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Invalid request.')
  return input as Record<string, unknown>
}

export function id(input: unknown): string {
  if (typeof input !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input)) {
    throw new ApiError(400, 'Invalid request ID.')
  }
  return input.toLowerCase()
}

export function text(input: unknown, field: string, max: number, min = 1): string {
  const value = typeof input === 'string' ? input.trim() : ''
  if (value.length < min || value.length > max) throw new ApiError(400, `Enter ${field} (${min}–${max} characters).`)
  return value
}
