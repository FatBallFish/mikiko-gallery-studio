import type { RouteId } from './types'

export type UserRouteState = {
  route: RouteId
  returnTo?: RouteId
  imageId?: string
  taskId?: string
  media?: 'image' | 'video'
  assetId?: string
  canvasId?: string
  intent?: 'login' | 'register' | 'reset'
}

export type UserRouteOptions = {
  returnTo?: RouteId
  imageId?: string | null
  taskId?: string | null
  media?: 'image' | 'video' | null
  assetId?: string | null
  canvasId?: string | null
  intent?: 'login' | 'register' | 'reset' | null
}

export const userRouteSet = new Set<RouteId>(['landing', 'login', 'home', 'genpic', 'creative-canvas', 'gallery', 'projects', 'public-gallery', 'checkout', 'api-keys', 'profile', 'settings', 'oauth-consent'])

export function parseUserHashState(hash: string): UserRouteState {
  const raw = hash.replace(/^#\/?/, '')
  const [path = 'landing', query = ''] = raw.split('?')
  const isRegisterAlias = path === 'register'
  const route = isRegisterAlias ? 'login' : (userRouteSet.has(path as RouteId) ? path as RouteId : 'landing')
  const params = new URLSearchParams(query)
  const returnTo = params.get('returnTo')
  const imageId = cleanRouteParam(params.get('image_id'))
  const taskId = cleanRouteParam(params.get('task_id'))
  const mediaValue = params.get('media')
  const media = mediaValue === 'image' || mediaValue === 'video' ? mediaValue : undefined
  const assetId = cleanRouteParam(params.get('asset_id'))
  const canvasId = cleanRouteParam(params.get('canvas_id'))
  const intentParam = params.get('intent')
  const intent = isRegisterAlias
    ? 'register'
    : (intentParam === 'login' || intentParam === 'register' || intentParam === 'reset' ? intentParam : undefined)
  return {
    route,
    returnTo: returnTo && userRouteSet.has(returnTo as RouteId) ? returnTo as RouteId : undefined,
    imageId,
    taskId,
    media,
    assetId,
    canvasId,
    ...(intent ? { intent } : {}),
  }
}

export function userHashForRoute(route: RouteId, options: UserRouteOptions = {}) {
  const params = new URLSearchParams()
  if (options.returnTo) params.set('returnTo', options.returnTo)
  const imageId = cleanRouteParam(options.imageId)
  if (imageId) params.set('image_id', imageId)
  const taskId = cleanRouteParam(options.taskId)
  if (taskId) params.set('task_id', taskId)
  if (options.media) params.set('media', options.media)
  const assetId = cleanRouteParam(options.assetId)
  if (assetId) params.set('asset_id', assetId)
  const canvasId = cleanRouteParam(options.canvasId)
  if (canvasId) params.set('canvas_id', canvasId)
  if (options.intent && options.intent !== 'login') params.set('intent', options.intent)
  const suffix = params.toString()
  return `/${route}${suffix ? `?${suffix}` : ''}`
}

function cleanRouteParam(value?: string | null) {
  const trimmed = value?.trim()
  return trimmed || undefined
}
