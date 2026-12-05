export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message) }
}

export function url(path: string, params?: Record<string, string | number | string[] | undefined>) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params ?? {})) {
    if (Array.isArray(value)) {
      if (value.length) query.set(name, value.join(','))
    } else if (value !== '' && value !== undefined) {
      query.set(name, String(value))
    }
  }
  return '/api/v1' + path + (query.size ? '?' + query : '')
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData
  const response = await fetch('/api/v1' + path, {
    method,
    headers: body === undefined || form ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new ApiError(
      response.status,
      typeof data.message === 'string' ? data.message : 'Something went wrong. Try again.',
      typeof data.code === 'string' ? data.code : undefined,
    )
  }
  return response.json()
}
