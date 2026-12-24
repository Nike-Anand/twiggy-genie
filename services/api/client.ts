import type {
  AuthSession,
  CartView,
  GenieChatResponse,
  GenieConfirmResponse,
  HealthResponse,
  MenuResponse,
  OrderView,
  ProfilePayload,
  SearchResult,
  ToolTraceEntry,
  UserProfile,
} from '@/types/api'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: unknown
  readonly body: Record<string, unknown>

  constructor(status: number, code: string, detail: unknown, body: Record<string, unknown> = {}) {
    super(typeof detail === 'string' ? detail : `Request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.body = body
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers,
    cache: 'no-store',
  })
  const body: unknown = await response.json().catch(() => undefined)
  const bodyRecord =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  if (!response.ok) {
    const detail =
      typeof bodyRecord.message === 'string'
        ? bodyRecord.message
        : typeof bodyRecord.detail === 'string'
          ? bodyRecord.detail
          : response.statusText
    const code =
      typeof bodyRecord.error === 'string' ? bodyRecord.error : `HTTP_${response.status}`
    throw new ApiError(response.status, code, detail, bodyRecord)
  }
  return body as T
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

export function getUserFacingError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (error instanceof ApiError) {
    const body = error.body as {
      total?: number
      budget?: number
      next_open_time?: string
    }
    if (error.code === 'OVER_BUDGET' && typeof body.budget === 'number') {
      const totalPart =
        typeof body.total === 'number'
          ? ` This change would make the cart ${inr.format(body.total)}.`
          : ''
      return `Budget limit exceeded — your cart allows up to ${inr.format(body.budget)}.${totalPart} Remove an item or raise your budget in Profile.`
    }
    if (error.code === 'RESTAURANT_CLOSED') {
      return body.next_open_time
        ? `This restaurant is closed right now. It opens at ${body.next_open_time} IST.`
        : 'This restaurant is closed right now.'
    }
    if (error.code === 'MIXED_RESTAURANT') {
      return 'Your cart has items from another restaurant. Replace the cart to add this dish.'
    }
    return error.message || fallback
  }
  return error instanceof Error ? error.message : fallback
}

export const authApi = {
  login: (credentials: { email: string; password: string }) =>
    apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  signup: (payload: {
    email: string
    password: string
    profile: ProfilePayload
  }) =>
    apiRequest<AuthSession>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest<AuthSession>('/api/auth/me'),
  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
}

export const profileApi = {
  get: () => apiRequest<UserProfile>('/api/profile'),
  update: (profile: ProfilePayload) =>
    apiRequest<UserProfile>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),
}

export interface SearchParamsInput {
  q?: string
  cuisine?: string
  veg?: boolean
  max_price?: number
  min_rating?: number
  max_eta?: number
  open_only?: boolean
  avoid_allergens?: string[]
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '' || value === false) continue
    search.set(key, String(value))
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

export const searchApi = {
  search: (input: SearchParamsInput = {}) =>
    apiRequest<SearchResult>(
      `/api/search${buildQuery({
        q: input.q?.trim() || undefined,
        cuisine: input.cuisine,
        veg: input.veg,
        max_price: input.max_price,
        min_rating: input.min_rating,
        max_eta: input.max_eta,
        open_only: input.open_only,
        avoid_allergens: input.avoid_allergens?.length
          ? input.avoid_allergens.join(',')
          : undefined,
      })}`,
    ),
}

export const restaurantsApi = {
  menu: (restaurantId: string) =>
    apiRequest<MenuResponse>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),
}

export const cartApi = {
  get: () => apiRequest<CartView>('/api/cart'),
  addItem: (input: { dish_id: string; qty: number; replace_cart?: boolean }) =>
    apiRequest<CartView>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  setQty: (dishId: string, qty: number) =>
    apiRequest<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ qty }),
    }),
  removeItem: (dishId: string) =>
    apiRequest<CartView>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
    }),
  addAllergens: (allergens: string[]) =>
    apiRequest<CartView>('/api/cart/allergens', {
      method: 'POST',
      body: JSON.stringify({ allergens }),
    }),
}

export const ordersApi = {
  list: () => apiRequest<{ orders: OrderView[] }>('/api/orders'),
  get: (orderId: string) => apiRequest<OrderView>(`/api/orders/${encodeURIComponent(orderId)}`),
  cancel: (orderId: string) =>
    apiRequest<OrderView>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    }),
}

export const genieApi = {
  chat: (payload: {
    session_id?: string
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  }) =>
    apiRequest<GenieChatResponse>('/api/genie/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirm: (payload: {
    session_id: string
    action: 'confirm' | 'cancel'
    acknowledge_high_value?: boolean
  }) =>
    apiRequest<GenieConfirmResponse>('/api/genie/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}

export type { ToolTraceEntry }

export const healthQuery = async (): Promise<HealthResponse> => {
  const data = await apiRequest<{ ok: boolean; restaurants?: number; dishes?: number }>(
    '/api/status',
  )
  return {
    status: data.ok ? 'ok' : 'unavailable',
    database: data.ok ? 'ok' : 'unavailable',
    restaurants: data.restaurants,
    dishes: data.dishes,
  }
}

export const profileQueryKeys = {
  current: ['profile'] as const,
}

export const menuQueryKeys = {
  all: ['menu'] as const,
  detail: (restaurantId: string) => [...menuQueryKeys.all, restaurantId] as const,
}

export const cartQueryKeys = {
  all: ['cart'] as const,
}

export const orderQueryKeys = {
  all: ['orders'] as const,
  list: () => [...orderQueryKeys.all, 'list'] as const,
  detail: (orderId: string) => [...orderQueryKeys.all, 'detail', orderId] as const,
}
