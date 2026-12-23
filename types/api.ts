export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg'

export interface AuthSession {
  user_id: string
  email: string
}

export interface UserProfile {
  userId: string
  city: string
  address: string
  lat: number
  lng: number
  diet: Diet
  allergens: string[]
  defaultBudget: number
}

export interface ProfilePayload {
  city: string
  address: string
  lat: number
  lng: number
  diet: Diet
  allergens: string[]
  default_budget: number
}

export interface SearchDishItem {
  dish_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
  eta_minutes: number
  restaurant: {
    id: string
    name: string
    city: string
    cuisine: string
    rating: number
    open_hours: string
    is_open: boolean
    price_band: number
  }
}

export interface SearchResult {
  results: SearchDishItem[]
  excluded_counts: Record<string, number>
  near_misses: SearchDishItem[]
  relaxed_constraint: string | null
}

export interface MenuDish {
  dish_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
  eligible: boolean
  policy_reasons: string[]
}

export interface MenuRestaurant {
  id: string
  name: string
  city: string
  cuisine: string
  rating: number
  open_hours: string
  is_open: boolean
  next_open_time: string | null
  price_band: number
}

export interface MenuResponse {
  restaurant: MenuRestaurant
  dishes: MenuDish[]
}

export interface CartItemView {
  dish_id: string
  name: string
  price: number
  qty: number
  subtotal: number
  prep_minutes: number
}

export interface CartView {
  id: string
  restaurant_id: string | null
  restaurant_name: string | null
  items: CartItemView[]
  extra_allergens: string[]
  budget: number
  total: number
  eta_minutes: number | null
  version: number
}

export interface OrderItemSnapshot {
  dish_id: string
  name: string
  price: number
  qty: number
  subtotal: number
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'

export interface OrderView {
  id: string
  status: OrderStatus
  total: number
  items: OrderItemSnapshot[]
  placed_at: string
  cancelled_at: string | null
}

export interface ToolTraceEntry {
  tool: string
  input: unknown
  resultCode: string
  durationMs: number
}

export interface SafetyReceipt {
  diet: string
  allergen_checks: string[]
  checks_passed: boolean
  excluded_count: number
  excluded_by_reason: Record<string, number>
}

export interface PreviewOrderResult {
  confirmation_id: string
  expires_at: string
  items: OrderItemSnapshot[]
  total: number
  eta_minutes: number
  needs_high_value_ack: boolean
  safety_receipt: SafetyReceipt
}

export interface PendingCheckout {
  confirmation_id: string
  cart_version: number
  total: number
  needs_high_value_ack: boolean
  expires_at: string
  preview: PreviewOrderResult
}

export interface GenieChatResponse {
  session_id: string
  text: string
  traces: ToolTraceEntry[]
  pending_checkout: PendingCheckout | null
  order: OrderView | null
}

export interface GenieConfirmResponse {
  ok: boolean
  order?: OrderView
  expired?: boolean
  pending_checkout?: PendingCheckout
  cancelled?: boolean
}

export interface HealthResponse {
  status: 'ok' | 'unavailable'
  database: 'ok' | 'unavailable'
  restaurants?: number
  dishes?: number
}
