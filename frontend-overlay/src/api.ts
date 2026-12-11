export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const headers: Record<string, string> = {'Content-Type':'application/json'}
  if (method !== 'GET') {
    const response = await fetch('/api/auth/csrf/', {credentials:'same-origin'})
    if (!response.ok) throw new Error('Не удалось получить CSRF-токен')
    headers['X-CSRFToken'] = (await response.json()).csrfToken
  }
  const response = await fetch(path, {method, headers, credentials:'same-origin', body: data === undefined ? undefined : JSON.stringify(data)})
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error?.message || body?.detail || JSON.stringify(body) || 'Ошибка сервера')
  return body as T
}

export type User = {id:number; login:string; email:string; name:string}

