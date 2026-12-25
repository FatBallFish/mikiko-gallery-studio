import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Balance, FeatureFlags, UserProfile, UserThemePreference } from '../../shared/api-types'
import { useBootstrapGuard } from './bootstrapGuard'
import { userApi } from '../../shared/user-api'
import { AppContext, protectedRoutes, Shell, ToastViewport } from './components'
import type { RouteId, SessionState, Toast, ToastTone } from './types'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { UploadTray } from './features/media/UploadTray'
import { PublicGalleryPage } from './pages/PublicGalleryPage'
import { CheckoutPage } from './pages/CheckoutPage'
import { ApiKeysPage } from './pages/ApiKeysPage'
import { ProfilePage } from './pages/ProfilePage'
import { SettingsPage } from './pages/SettingsPage'
import { OAuthConsentPage } from './pages/OAuthConsentPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { ProjectProvider } from './ProjectContext'
import { parseUserHashState, userHashForRoute, type UserRouteOptions } from './routeState'
import { oidcAuthorizeHref, readOIDCCallback, sanitizeOIDCReturnTo, stripSSOSilent } from './oidcLogin'
import { applyThemePreference, readLocalThemePreference, serializeThemePreference, themePreferenceFromProfile, writeLocalThemePreference } from './themePreferences'
import { DEFAULT_FEATURE_FLAGS, featureAvailability } from './featureAvailability'
import { createCanvasRouteLoading } from './canvasRouteLoading'

const sessionKey = 'pic-gallery-user-session'
const LandingPage = lazy(() => import('./pages/LandingPage'))
const CreationPage = lazy(async () => ({ default: (await import('./features/creation/CreationPage')).CreationPage }))
const MediaAssetsPage = lazy(async () => ({ default: (await import('./studio/StudioAssetVault')).StudioAssetVault }))
const CanvasListRoute = createCanvasRouteLoading(async () => ({ default: (await import('./studio/StudioCanvasHub')).StudioCanvasHub }))
const CanvasEditorRoute = createCanvasRouteLoading(async () => ({ default: (await import('./studio/StudioInfiniteCanvas')).StudioInfiniteCanvas }))

function WorkspaceRouteFallback() {
  return (
    <div className="grid min-h-[60dvh] place-items-center p-8" role="status">
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] px-8 py-6 shadow-lg">
        <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[var(--accent)]" aria-hidden="true" />
        <span className="text-xs font-medium text-[var(--ink-2)]">正在载入创作工作台...</span>
      </div>
    </div>
  )
}

function parseHash() {
  return parseUserHashState(window.location.hash)
}

function writeHash(route: RouteId, options?: UserRouteOptions) {
  window.location.hash = userHashForRoute(route, options)
}

function readStoredSession(): SessionState | null {
  try {
    const raw = window.localStorage.getItem(sessionKey)
    return raw ? JSON.parse(raw) as SessionState : null
  } catch {
    return null
  }
}

export default function App() {
  const bootstrap = useBootstrapGuard()

  if (bootstrap.phase === 'ready') return <UserApplication />
  if (bootstrap.phase === 'broken') {
    return <BootstrapFailure message={`服务初始化配置异常${bootstrap.diagnostic_code ? ` (${bootstrap.diagnostic_code})` : ''}，请联系运维人员处理。`} onRetry={bootstrap.retry} />
  }
  if (bootstrap.phase === 'error') {
    return <BootstrapFailure message="暂时无法确认服务初始化状态，请检查 API 地址或网络连接后重试。" onRetry={bootstrap.retry} />
  }
  return (
    <div className="grid min-h-screen place-items-center bg-[var(--bg)] p-6" role="status">
      <div className="flex flex-col items-center gap-3.5 rounded-3xl border border-[var(--line)] bg-[var(--bg-elev)] px-9 py-7 shadow-xl">
        <span className="h-3 w-3 animate-pulse rounded-full bg-[var(--accent)] shadow-[0_0_18px_var(--accent)]" aria-hidden="true" />
        <span className="text-xs font-medium tracking-wide text-[var(--ink-2)]">正在检查服务状态...</span>
      </div>
    </div>
  )
}

function BootstrapFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--bg)] p-6">
      <section className="w-full max-w-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--fg)]" role="alert">
        <h1 className="text-lg font-semibold">服务暂不可用</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{message}</p>
        <button className="mt-5 min-h-10 border border-[var(--border)] px-4 text-sm hover:border-[var(--accent)]" type="button" onClick={onRetry}>重试</button>
      </section>
    </main>
  )
}

function UserApplication() {
  const initial = parseHash()
  const [route, setRoute] = useState<RouteId>(initial.route)
  const [returnTo, setReturnTo] = useState<RouteId | undefined>(initial.returnTo)
  const [routeImageId, setRouteImageId] = useState<string | undefined>(initial.imageId)
  const [routeTaskId, setRouteTaskId] = useState<string | undefined>(initial.taskId)
  const [routeMedia, setRouteMedia] = useState<'image' | 'video' | undefined>(initial.media)
  const [routeAssetId, setRouteAssetId] = useState<string | undefined>(initial.assetId)
  const [routeCanvasId, setRouteCanvasId] = useState<string | undefined>(initial.canvasId)
  const [routeIntent, setRouteIntent] = useState<'login' | 'register' | 'reset' | undefined>(initial.intent)
  const [session, setSession] = useState<SessionState | null>(() => readStoredSession())
  const sessionRef = useRef<SessionState | null>(session)
  const sessionVersionRef = useRef(0)
  const routeRef = useRef<RouteId>(initial.route)
  const expiredNoticeRef = useRef(false)
  const [profile, setProfile] = useState<UserProfile | null>(() => readStoredSession()?.profile ?? null)
  const [balance, setBalance] = useState<Balance | null>(null)
  const [featureFlags, setFeatureFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS)
  const flagsLoadedRef = useRef(false)
  const ssoSilentHandledRef = useRef(false)
  const ssoCleanPathRef = useRef<string | null>(null)
  const oidcCallbackHandledRef = useRef(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [themePreference, setThemePreferenceState] = useState<UserThemePreference>(() => (
    themePreferenceFromProfile(readStoredSession()?.profile) ?? readLocalThemePreference()
  ))

  const notify = useCallback((tone: ToastTone, message: string) => {
    setToasts((items) => [...items, { id: Date.now() + Math.random(), tone, message, durationMs: tone === 'error' || tone === 'warn' ? 6500 : 4200 }].slice(-4))
  }, [])
  const dismissToast = useCallback((id: number) => {
    setToasts((items) => items.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => {
    let cancelled = false
    void userApi.getFeatureFlags().then((flags) => {
      if (cancelled) return
      flagsLoadedRef.current = true
      setFeatureFlags(flags)
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  // Mikiko ID silent login: the portal enters with ?sso=silent; strip the
  // marker once, remember the clean target, and when the flags are
  // authoritative redirect anonymous visitors straight into the OIDC
  // authorization flow (doc strategy A).
  useEffect(() => {
    if (ssoSilentHandledRef.current) return
    if (ssoCleanPathRef.current === null) {
      const stripped = stripSSOSilent()
      if (!stripped.active || sessionRef.current?.token) {
        ssoSilentHandledRef.current = true
        return
      }
      ssoCleanPathRef.current = stripped.cleanPath
    }
    if (!flagsLoadedRef.current) return
    ssoSilentHandledRef.current = true
    if (featureFlags.oidc_login.enabled) {
      window.location.href = oidcAuthorizeHref(`${window.location.origin}${ssoCleanPathRef.current}`)
    }
  }, [featureFlags])


  useEffect(() => {
    routeRef.current = route
  }, [route])

  useEffect(() => {
    applyThemePreference(themePreference)
    writeLocalThemePreference(themePreference)
  }, [themePreference])

  const expireSession = useCallback(() => {
    sessionVersionRef.current += 1
    sessionRef.current = null
    setSession(null)
    setProfile(null)
    setBalance(null)
    window.localStorage.removeItem(sessionKey)
    if (!expiredNoticeRef.current) {
      expiredNoticeRef.current = true
      notify('error', '登录已过期，需要重新登录')
    }
    const currentRoute = routeRef.current
    if (protectedRoutes.includes(currentRoute)) {
      writeHash('login', {
        returnTo: currentRoute,
        imageId: currentRoute === 'public-gallery' ? routeImageId : undefined,
        taskId: currentRoute === 'genpic' ? routeTaskId : undefined,
        canvasId: currentRoute === 'creative-canvas' ? routeCanvasId : undefined,
      })
    }
  }, [notify, routeCanvasId, routeImageId, routeTaskId])

  useLayoutEffect(() => {
    userApi.configureAuth({
      getToken: () => sessionRef.current?.token,
      getSessionVersion: () => sessionVersionRef.current,
      onUnauthorized: async () => {
        const refreshSessionVersion = sessionVersionRef.current
        try {
          const refreshed = await userApi.refreshSession()
          if (sessionVersionRef.current !== refreshSessionVersion) return null
          const currentProfile = sessionRef.current?.profile ?? profile ?? refreshed.profile ?? {
            id: String(refreshed.user_id ?? ''),
            email: '',
            has_password: false,
            display_name: 'Mikiko User',
            avatar_initials: 'PG',
            tier: 'FREE' as const,
            group: 'DEFAULT',
            signature: '',
            preferences: { model_group: 'plus-image', base_resolution: 'auto', quality: 'auto', aspect_ratio: '16:9', image_count: 1 },
          }
          const nextSession = { token: refreshed.access_token, profile: currentProfile }
          sessionRef.current = nextSession
          setSession(nextSession)
          window.localStorage.setItem(sessionKey, JSON.stringify(nextSession))
          expiredNoticeRef.current = false
          return refreshed.access_token
        } catch {
          if (sessionVersionRef.current === refreshSessionVersion) expireSession()
          return null
        }
      },
      onError: (error) => {
        if (error.status === 401) expireSession()
      },
    })
  }, [expireSession, profile])

  const installSession = useCallback((nextSession: SessionState, options?: { applyProfileTheme?: boolean }) => {
    sessionRef.current = nextSession
    setSession(nextSession)
    setProfile(nextSession.profile)
    if (options?.applyProfileTheme) {
      const profileTheme = themePreferenceFromProfile(nextSession.profile)
      if (profileTheme) setThemePreferenceState(profileTheme)
    }
    window.localStorage.setItem(sessionKey, JSON.stringify(nextSession))
  }, [])


  const refreshAccount = useCallback(async () => {
    const currentSession = sessionRef.current
    if (!currentSession?.token) return
    const refreshAccountVersion = sessionVersionRef.current
    try {
      const [nextProfile, nextBalance] = await Promise.all([userApi.getProfile(), userApi.getBalance()])
      if (sessionVersionRef.current !== refreshAccountVersion) return
      const latestToken = sessionRef.current?.token
      if (!latestToken) return
      setProfile(nextProfile)
      setBalance(nextBalance)
      installSession({ token: latestToken, profile: nextProfile })
    } catch (caught) {
      if (sessionVersionRef.current !== refreshAccountVersion) return
      if (caught && typeof caught === 'object' && 'status' in caught && caught.status === 401) {
        if (sessionVersionRef.current === refreshAccountVersion) expireSession()
        return
      }
      throw caught
    }
  }, [expireSession, installSession])


  useEffect(() => {
    const updateRoute = () => {
      const parsed = parseHash()
      setRoute(parsed.route)
      setReturnTo(parsed.returnTo)
      setRouteImageId(parsed.imageId)
      setRouteTaskId(parsed.taskId)
      setRouteMedia(parsed.media)
      setRouteAssetId(parsed.assetId)
      setRouteCanvasId(parsed.canvasId)
      setRouteIntent(parsed.intent)
    }
    window.addEventListener('hashchange', updateRoute)
    if (!window.location.hash) writeHash(session ? 'home' : 'landing')
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [session])

  useEffect(() => {
    if (session) void refreshAccount()
  }, [session?.token, refreshAccount])

  useEffect(() => {
    if (sessionRef.current) return
    if (!window.localStorage.getItem(sessionKey)) return
    let cancelled = false
    async function bootstrap() {
      try {
        const refreshed = await userApi.refreshSession()
        sessionRef.current = { token: refreshed.access_token, profile: profile ?? {
          id: String(refreshed.user_id ?? ''),
          email: '',
          has_password: false,
          display_name: 'Mikiko User',
          avatar_initials: 'PG',
          tier: 'FREE',
          group: 'DEFAULT',
          signature: '',
          preferences: { model_group: 'plus-image', base_resolution: 'auto', quality: 'auto', aspect_ratio: '16:9', image_count: 1 },
        } }
        const nextProfile = await userApi.getProfile()
        if (cancelled) return
        installSession({ token: refreshed.access_token, profile: nextProfile }, { applyProfileTheme: true })
        setBalance(await userApi.getBalance())
      } catch {
        window.localStorage.removeItem(sessionKey)
      }
    }
    void bootstrap()
    return () => { cancelled = true }
  }, [installSession, profile])

  useEffect(() => {
    if (!session && protectedRoutes.includes(route)) {
      writeHash('login', {
        returnTo: route,
        imageId: route === 'public-gallery' ? routeImageId : undefined,
        taskId: route === 'genpic' ? routeTaskId : undefined,
        canvasId: route === 'creative-canvas' ? routeCanvasId : undefined,
      })
    }
    if (session && route === 'login') {
      writeHash(returnTo ?? 'home', {
        imageId: returnTo === 'public-gallery' ? routeImageId : undefined,
        taskId: returnTo === 'genpic' ? routeTaskId : undefined,
      })
    }
  }, [route, returnTo, routeImageId, routeTaskId, routeMedia, routeAssetId, routeCanvasId, session])

  const navigate = useCallback((next: RouteId, options?: UserRouteOptions) => {
    writeHash(next, options)
  }, [])

  const setThemePreference = useCallback(async (patch: Partial<UserThemePreference>) => {
    const next = { ...themePreference, ...patch } as UserThemePreference
    setThemePreferenceState(next)
    writeLocalThemePreference(next)
    applyThemePreference(next)
    if (!sessionRef.current?.token) return
    try {
      const nextProfile = await userApi.updatePreferences({
        theme: serializeThemePreference(next),
        theme_mode: next.mode,
        accent_theme: next.accent,
      })
      setProfile(nextProfile)
      sessionRef.current = { token: sessionRef.current.token, profile: nextProfile }
      setSession(sessionRef.current)
      window.localStorage.setItem(sessionKey, JSON.stringify(sessionRef.current))
    } catch {
      notify('warn', '主题偏好已应用到本机，但暂未同步到账户')
    }
  }, [installSession, notify, themePreference])

  // Full-page return from the OIDC provider: exchange code+state for a
  // platform session, install it through the app session pipeline and restore
  // the recorded target route (hash navigation keeps the SPA alive).
  useEffect(() => {
    if (oidcCallbackHandledRef.current) return
    const callback = readOIDCCallback()
    if (!callback) return
    oidcCallbackHandledRef.current = true
    window.history.replaceState(null, '', '/')
    if (!('code' in callback)) {
      writeHash('login')
      return
    }
    void (async () => {
      try {
        const result = await userApi.completeOIDCLogin(callback.code, callback.state)
        const profile = await userApi.getProfileWithToken(result.access_token)
        sessionVersionRef.current += 1
        expiredNoticeRef.current = false
        installSession({ token: result.access_token, profile }, { applyProfileTheme: true })
        notify('success', '登录成功，欢迎回到 Mikiko Studio')
        const target = sanitizeOIDCReturnTo(result.return_to)
        // Restore the query as well as the hash: MCP consent carries its
        // server-side request ID in ?oauth_request, outside the SPA route.
        window.history.replaceState(null, '', target)
        const parsed = parseUserHashState(new URL(target).hash || '#/home')
        writeHash(parsed.route === 'login' || parsed.route === 'landing' ? 'home' : parsed.route, {
          imageId: parsed.imageId,
          taskId: parsed.taskId,
          canvasId: parsed.canvasId,
          media: parsed.media,
          assetId: parsed.assetId,
        })
      } catch {
        writeHash('login')
      }
    })()
  }, [installSession, notify])

  const login = useCallback(async (nextSession: SessionState, target?: RouteId, options?: { imageId?: string | null; taskId?: string | null }) => {
    sessionVersionRef.current += 1
    expiredNoticeRef.current = false
    installSession(nextSession, { applyProfileTheme: true })
    notify('success', '登录成功，欢迎回到 Mikiko Studio')
    const destination = target ?? returnTo ?? 'home'
    writeHash(destination, {
      imageId: destination === 'public-gallery' ? options?.imageId ?? routeImageId : undefined,
      taskId: destination === 'genpic' ? options?.taskId ?? routeTaskId : undefined,
      canvasId: destination === 'creative-canvas' ? routeCanvasId : undefined,
    })
  }, [installSession, notify, returnTo, routeCanvasId, routeImageId, routeTaskId])

  const logout = useCallback(async () => {
    const logoutRequest = userApi.logout().catch(() => undefined)
    sessionVersionRef.current += 1
    sessionRef.current = null
    window.localStorage.removeItem(sessionKey)
    setSession(null)
    setProfile(null)
    setBalance(null)
    notify('info', '已退出登录')
    writeHash('login')
    await logoutRequest
  }, [notify])

  const appValue = useMemo(() => ({
    route,
    isAuthenticated: Boolean(session),
    session,
    profile,
    balance,
    featureFlags,
    themePreference,
    setThemePreference,
    refreshAccount,
    navigate,
    login,
    logout,
    notify,
  }), [route, session, profile, balance, featureFlags, themePreference, setThemePreference, refreshAccount, navigate, login, logout, notify])

  const page = useMemo(() => {
    if (!session && protectedRoutes.includes(route)) {
      return <LoginPage initialIntent={routeIntent} returnTo={route} imageId={route === 'public-gallery' ? routeImageId : undefined} taskId={route === 'genpic' ? routeTaskId : undefined} />
    }
    switch (route) {
      case 'login':
        return <LoginPage initialIntent={routeIntent} returnTo={returnTo} imageId={returnTo === 'public-gallery' ? routeImageId : undefined} taskId={returnTo === 'genpic' ? routeTaskId : undefined} />
      case 'home':
        return <Shell><HomePage /></Shell>
      case 'genpic':
        return <Shell><Suspense fallback={<WorkspaceRouteFallback />}><CreationPage initialTaskId={routeTaskId} initialMedia={routeMedia} initialAssetId={routeAssetId} videoCreationEnabled={featureFlags.video_creation} /></Suspense></Shell>
      case 'creative-canvas':
        if (!featureAvailability(featureFlags).canOpenCanvasHistory(routeCanvasId)) return <Shell><HomePage /></Shell>
        return routeCanvasId
          ? <CanvasEditorRoute key={routeCanvasId} pageProps={{ canvasID: routeCanvasId, onBack: () => writeHash('creative-canvas') }} onBack={() => writeHash('creative-canvas')} backLabel="返回画布列表" />
          : <Shell scrollMode="document"><CanvasListRoute pageProps={{ onOpen: (canvasID) => writeHash('creative-canvas', { canvasId: canvasID }) }} onBack={() => writeHash('home')} backLabel="返回工作台" /></Shell>
      case 'gallery':
        return <Shell><Suspense fallback={<WorkspaceRouteFallback />}><MediaAssetsPage /></Suspense></Shell>
      case 'projects':
        return <Shell scrollMode="document"><ProjectsPage /></Shell>
      case 'public-gallery':
        return <Shell><PublicGalleryPage imageId={routeImageId} /></Shell>
      case 'checkout':
        return <Shell><CheckoutPage /></Shell>
      case 'api-keys':
        return <Shell><ApiKeysPage /></Shell>
      case 'profile':
        return <Shell scrollMode="document"><ProfilePage /></Shell>
      case 'oauth-consent':
        return <OAuthConsentPage />
      case 'settings':
        return <Shell><SettingsPage /></Shell>
      case 'landing':
      default:
        return (
          <Suspense fallback={<main className="min-h-screen bg-[var(--bg)]" aria-label="正在载入首页" />}>
            <LandingPage />
          </Suspense>
        )
    }
  }, [route, returnTo, routeCanvasId, routeImageId, routeTaskId, routeMedia, routeAssetId, routeIntent, session, featureFlags])

  const projectUserID = String(profile?.id || session?.profile.id || '')

  useEffect(() => {
    document.documentElement.dataset.userRoute = route
  }, [route])

  return (
    <AppContext.Provider value={appValue}>
      {session && projectUserID ? (
        <ProjectProvider key={projectUserID} userID={projectUserID}>{page}{featureFlags.media_upload ? <UploadTray hidden={route === 'oauth-consent' || (route === 'creative-canvas' && Boolean(routeCanvasId))} /> : null}</ProjectProvider>
      ) : (
        <ProjectProvider key="guest" userID="">{page}</ProjectProvider>
      )}
      <ToastViewport toasts={toasts} onExpire={dismissToast} />
    </AppContext.Provider>
  )
}
