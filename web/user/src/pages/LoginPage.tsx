import { FormEvent, KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { Compass, FilmStrip, LockKey, MagicWand, Moon, ShieldCheck, Stack, Sun } from '@phosphor-icons/react'
import { cn } from '../../../shared/classnames'
import type { SignupGrantResult } from '../../../shared/api-types'
import { userApi } from '../../../shared/user-api'
import { PrismBrandMark, siteBrand } from '../brand'
import { useApp } from '../components'
import { featureAvailability } from '../featureAvailability'
import { oidcAuthorizeHref, targetURLAfterLogin } from '../oidcLogin'
import type { RouteId } from '../types'
import { AuroraSilkCanvas } from '../ui/reactbits'
import { errorMessage } from '../useApiResource'
import { landingAssetUrl } from './landingContent'
import { loginCopy, loginLocale } from './loginCopy'
import {
  loginPresentation,
  firstLoginInvalidField,
  loginCooldownForEmail,
  nextLoginFlow,
  nextLoginModeForKey,
  normalizeLoginEmail,
  validateLoginFields,
  type LoginFieldErrors,
  type LoginIntent,
  type LoginMode,
} from './loginPresentation'

const lastLoginEmailKey = 'pic-gallery-last-login-email'

const loginClasses = {
  footer: 'mt-6 text-center text-xs text-[var(--u-muted)]',
  footerAction: 'font-semibold text-[var(--u-accent-text)] hover:underline',
  inputBase:
    'h-11 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-sm text-[var(--u-text)] placeholder:text-[var(--u-faint)] transition-colors focus:border-amber-500 focus:outline-none disabled:opacity-60',
  inputInvalid: 'border-rose-500/70 focus:border-rose-500',
  fieldError: 'mt-1.5 text-xs font-medium text-rose-500',
}

function readLastLoginEmail() {
  try {
    return window.localStorage.getItem(lastLoginEmailKey) ?? ''
  } catch {
    return ''
  }
}

function rememberLoginEmail(email: string) {
  try {
    window.localStorage.setItem(lastLoginEmailKey, email)
  } catch {
    // Login must not depend on local persistence.
  }
}

export function LoginPage({
  returnTo,
  imageId,
  taskId,
  initialIntent,
}: {
  returnTo?: RouteId
  imageId?: string
  taskId?: string
  initialIntent?: LoginIntent
}) {
  const app = useApp()
  const env = import.meta.env as Record<string, string | undefined>
  const copy = loginCopy[loginLocale()]
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const passwordTabRef = useRef<HTMLButtonElement>(null)
  const codeTabRef = useRef<HTMLButtonElement>(null)
  const [mode, setMode] = useState<LoginMode>(
    initialIntent === 'register' || initialIntent === 'reset'
      ? 'code'
      : env.VITE_AUTH_DEFAULT_MODE === 'code'
        ? 'code'
        : 'password',
  )
  // Unify `register` entry directly into the Demo's 2-tab unified login/register view (`mode = 'code'`)
  // so `#/register` and clicking register never drop out into a legacy form!
  const [intent, setIntent] = useState<LoginIntent>(
    initialIntent === 'reset' ? 'reset' : 'login',
  )

  useEffect(() => {
    if (!initialIntent) return
    if (initialIntent === 'reset') {
      setIntent('reset')
      setMode('code')
    } else if (initialIntent === 'register') {
      setIntent('login')
      setMode('code')
    } else {
      setIntent('login')
    }
  }, [initialIntent])

  const [email, setEmail] = useState(() => readLastLoginEmail())
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSetupToken, setPasswordSetupToken] = useState('')
  const [pendingSignupGrant, setPendingSignupGrant] = useState<SignupGrantResult | undefined>(undefined)
  const [showPassword, setShowPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [cooldownEmail, setCooldownEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<LoginFieldErrors>({})
  const [formError, setFormError] = useState('')
  const [codeSent, setCodeSent] = useState(false)

  const effectiveCooldown = loginCooldownForEmail(cooldown, cooldownEmail, email)
  const presentation = loginPresentation({
    mode,
    intent,
    busy,
    sending,
    cooldown: effectiveCooldown,
    passwordSetupRequired: Boolean(passwordSetupToken),
  })
  const availability = featureAvailability(app.featureFlags)
  const showLocalEntry = availability.showLocalLoginForm || Boolean(passwordSetupToken)
  const isDark = app.themePreference.mode === 'dark'
  const themeMode: 'dark' | 'light' = isDark ? 'dark' : 'light'
  const activeTabId = `${formId}-${mode}-tab`
  const glassOrchidUrl = landingAssetUrl(import.meta.env.BASE_URL, '/art/glass-orchid.jpg')
  const isUnifiedLogin = intent === 'login' && !passwordSetupToken

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  function clearFieldError(field: keyof LoginFieldErrors) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
    setFormError('')
  }

  function focusFirstInvalidField(validation: LoginFieldErrors) {
    const field = firstLoginInvalidField(validation, mode, intent, Boolean(passwordSetupToken))
    if (!field) return
    window.requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLInputElement>(`[data-auth-field="${field}"]`)?.focus()
    })
  }

  function changeMode(nextMode: LoginMode) {
    if (nextMode === mode && intent === 'login' && !passwordSetupToken) return
    const next = nextLoginFlow(nextMode, cooldown)
    setMode(next.mode)
    setIntent(next.intent)
    setCooldown(next.cooldown)
    setCode(next.code)
    setPasswordSetupToken('')
    setPendingSignupGrant(undefined)
    setNewPassword('')
    setConfirmPassword('')
    setErrors({})
    setFormError('')
    setCodeSent(next.codeSent)
  }

  function changeIntent(nextIntent: LoginIntent) {
    if (nextIntent === 'register') {
      changeMode('code')
      return
    }
    const next = nextLoginFlow(nextIntent, cooldown)
    setIntent(next.intent)
    setMode(next.mode)
    setCooldown(next.cooldown)
    setCode(next.code)
    setPasswordSetupToken('')
    setPendingSignupGrant(undefined)
    setNewPassword('')
    setConfirmPassword('')
    setErrors({})
    setFormError('')
    setCodeSent(next.codeSent)
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const nextMode = nextLoginModeForKey(mode, event.key)
    if (!nextMode) return
    event.preventDefault()
    changeMode(nextMode)
    const target = nextMode === 'password' ? passwordTabRef : codeTabRef
    window.requestAnimationFrame(() => target.current?.focus())
  }

  function startOIDCLogin() {
    window.location.href = oidcAuthorizeHref(targetURLAfterLogin(returnTo, imageId, taskId))
  }

  async function sendCode() {
    const validation = validateLoginFields({
      mode: 'code',
      intent,
      email,
      password,
      code: '123456',
      newPassword: intent === 'reset' ? '12345678' : '',
      confirmPassword: '',
      passwordSetupRequired: false,
    })
    if (validation.email) {
      setErrors((current) => ({ ...current, email: validation.email }))
      focusFirstInvalidField({ email: validation.email })
      return
    }

    setSending(true)
    setFormError('')
    setCodeSent(false)
    try {
      if (intent === 'reset') await userApi.requestPasswordReset(email.trim())
      else await userApi.sendEmailCode(email.trim(), presentation.codeScene)
      setCooldownEmail(normalizeLoginEmail(email))
      setCooldown(60)
      setCodeSent(true)
      app.notify('success', '验证码已发送，请查看邮箱')
    } catch (caught) {
      const message = `${copy.sendCodeFailed}: ${errorMessage(caught)}`
      setFormError(message)
      app.notify('error', message)
    } finally {
      setSending(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateLoginFields({
      mode,
      intent,
      email,
      password,
      code,
      newPassword,
      confirmPassword,
      passwordSetupRequired: Boolean(passwordSetupToken),
    })
    setErrors(validation)
    setFormError('')
    if (Object.keys(validation).length > 0) {
      focusFirstInvalidField(validation)
      return
    }

    setBusy(true)
    try {
      if (passwordSetupToken) {
        const result = await userApi.completePasswordSetup(passwordSetupToken, newPassword)
        const profile = await userApi.getProfileWithToken(result.access_token)
        rememberLoginEmail(email.trim())
        setPasswordSetupToken('')
        setNewPassword('')
        setConfirmPassword('')
        await app.login({ token: result.access_token, profile }, returnTo, { imageId, taskId })
        if (pendingSignupGrant?.granted) {
          app.notify(
            'success',
            `已领取 ${pendingSignupGrant.balance.trial_points ?? pendingSignupGrant.balance.available_points} 体验积分`,
          )
          await app.refreshAccount()
        }
        return
      }

      if (intent === 'reset') {
        await userApi.confirmPasswordReset(email.trim(), code.trim(), newPassword)
        app.notify('success', '密码已重置，请使用新密码登录')
        setPassword(newPassword)
        setCode('')
        setNewPassword('')
        changeIntent('login')
        return
      }

      const result =
        mode === 'password'
          ? await userApi.loginWithPassword(email.trim(), password)
          : await userApi.loginWithEmailCode(email.trim(), code.trim())
      if (result.password_setup_required) {
        setPasswordSetupToken(result.password_setup_token)
        setPendingSignupGrant(result.signup_grant)
        setPassword('')
        setCode('')
        setNewPassword('')
        setConfirmPassword('')
        return
      }
      const profile = await userApi.getProfileWithToken(result.access_token)
      rememberLoginEmail(email.trim())
      await app.login({ token: result.access_token, profile }, returnTo, { imageId, taskId })
      if (result.signup_grant?.granted) {
        app.notify(
          'success',
          `已领取 ${result.signup_grant.balance.trial_points ?? result.signup_grant.balance.available_points} 体验积分`,
        )
        await app.refreshAccount()
      }
    } catch (caught) {
      const title =
        intent === 'reset'
          ? copy.resetPasswordFailed
          : mode === 'password'
            ? copy.passwordLoginFailed
            : copy.codeLoginFailed
      const message = `${title}: ${errorMessage(caught)}`
      setFormError(message)
      app.notify('error', message)
    } finally {
      setBusy(false)
    }
  }

  const headingTitle = isUnifiedLogin ? '进入 Mikiko 创作空间' : presentation.title
  const headingSummary = isUnifiedLogin
    ? '未注册邮箱通过验证码验证后将自动创建账户并按平台规则发放新客体验额度。'
    : presentation.summary
  const submitButtonText = isUnifiedLogin
    ? busy
      ? '正在验证并同步工作空间...'
      : '进入创作工作台'
    : presentation.submitLabel

  return (
    <main className="relative grid min-h-[100dvh] grid-cols-1 bg-[var(--u-bg)] text-[var(--u-text)] lg:grid-cols-12">
      {/* Left Ambient Shader & Featured Artwork Showcase (Zero Fake Testimonials!) */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-[var(--u-border)] bg-[var(--u-bg-alt)] p-10 lg:col-span-7 lg:flex">
        <AuroraSilkCanvas intensity={1.1} themeMode={themeMode} />

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => app.navigate('landing')}
            aria-label={`${siteBrand.name} 首页`}
            className="text-left"
          >
            <PrismBrandMark subtitle="CREATIVE IDENTITY VAULT" />
          </button>
          <button
            type="button"
            onClick={() => app.navigate('landing')}
            className="rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 py-1.5 text-xs text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
          >
            ← 返回企业官网
          </button>
        </div>

        <div className="relative z-10 my-auto max-w-xl space-y-6 py-8">
          <div className="overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] shadow-[var(--u-shadow)]">
            <img
              src={glassOrchidUrl}
              alt="Mikiko Studio Featured Piece"
              decoding="async"
              fetchPriority="high"
              className="aspect-[16/10] w-full object-cover"
            />
            <div className="flex items-center justify-between px-5 py-3.5 text-xs">
              <span className="font-medium text-[var(--u-text)]">
                《烟熏吹制玻璃机械兰花》 · 微距光学合成
              </span>
              <span className="font-mono font-semibold text-[var(--u-accent-text)]">
                2048 × 2048 · PNG
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: MagicWand, title: '多引擎图像合成', sub: '文生图 · 参考图精修' },
              { icon: FilmStrip, title: '六模态视频运镜', sub: '首尾帧 · 多模态参考' },
              { icon: Compass, title: '无限节点画布', sub: '连线编排 · 分组资产库' },
            ].map((feat) => {
              const Icon = feat.icon
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)]/85 p-3.5 backdrop-blur-md"
                >
                  <Icon size={16} className="text-[var(--u-accent-text)]" />
                  <div className="mt-2 text-xs font-semibold text-[var(--u-text)]">{feat.title}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--u-muted)]">{feat.sub}</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--u-faint)]">
          <span className="inline-flex items-center gap-1.5">
            <Stack size={13} className="text-[var(--u-accent-text)]" />
            项目级私有签名资产隔离
          </span>
          <span>·</span>
          <span>Access + Refresh 无感会话续期</span>
          <span>·</span>
          <span>前置积分估价与失败自动退回</span>
        </div>
      </section>

      {/* Right Form Column (Adaptive Obsidian Dark & Alabaster Light) */}
      <section
        aria-labelledby={`${formId}-title`}
        className="relative flex flex-col justify-center bg-[var(--u-panel)] px-6 py-12 sm:px-12 lg:col-span-5"
      >
        <div className="absolute top-6 right-6 hidden lg:block">
          <button
            type="button"
            onClick={() => void app.setThemePreference({ mode: isDark ? 'light' : 'dark' })}
            aria-label={isDark ? '切换到皓白亮色主题' : '切换到黑曜暗色主题'}
            title={isDark ? '切换到皓白亮色主题' : '切换到黑曜暗色主题'}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 py-1.5 text-xs font-medium text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
          >
            {isDark ? (
              <>
                <Sun size={14} className="text-amber-400" />
                <span>皓白亮色</span>
              </>
            ) : (
              <>
                <Moon size={14} className="text-amber-600" />
                <span>黑曜暗色</span>
              </>
            )}
          </button>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={() => app.navigate('landing')}
              aria-label={`${siteBrand.name} 首页`}
              className="text-left"
            >
              <PrismBrandMark />
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void app.setThemePreference({ mode: isDark ? 'light' : 'dark' })}
                aria-label={isDark ? '切换到皓白亮色主题' : '切换到黑曜暗色主题'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-[var(--u-text-2)]"
              >
                {isDark ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-amber-600" />}
              </button>
              <button
                type="button"
                onClick={() => app.navigate('landing')}
                className="rounded-full border border-[var(--u-border-strong)] px-3 py-1.5 text-xs text-[var(--u-text-2)]"
              >
                返回官网
              </button>
            </div>
          </div>

          {intent !== 'login' ? (
            <button
              type="button"
              disabled={busy || sending}
              onClick={() => changeIntent('login')}
              className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3 py-1 text-xs font-medium text-[var(--u-text-2)] transition-colors hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              返回登录
            </button>
          ) : null}

          <div className="space-y-2">
            <h1
              id={`${formId}-title`}
              className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-[var(--u-text)] sm:text-3xl"
            >
              {headingTitle}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--u-muted)]">
              {headingSummary}
            </p>
          </div>

          {intent === 'login' && !passwordSetupToken && showLocalEntry ? (
            <div
              role="tablist"
              aria-label="登录方式"
              className="mt-7 grid grid-cols-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1"
            >
              <button
                id={`${formId}-password-tab`}
                ref={passwordTabRef}
                type="button"
                role="tab"
                aria-selected={mode === 'password'}
                aria-controls={`${formId}-form`}
                tabIndex={mode === 'password' ? 0 : -1}
                disabled={busy || sending}
                onClick={() => changeMode('password')}
                onKeyDown={handleTabKeyDown}
                className={cn(
                  'relative rounded-xl py-2.5 text-xs font-semibold transition-colors',
                  mode === 'password'
                    ? 'text-zinc-950'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                )}
              >
                {mode === 'password' ? (
                  <motion.span
                    layoutId="authModePill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="pointer-events-none absolute inset-0 rounded-xl bg-amber-400 shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">账号密码登录</span>
              </button>

              <button
                id={`${formId}-code-tab`}
                ref={codeTabRef}
                type="button"
                role="tab"
                aria-selected={mode === 'code'}
                aria-controls={`${formId}-form`}
                tabIndex={mode === 'code' ? 0 : -1}
                disabled={busy || sending}
                onClick={() => changeMode('code')}
                onKeyDown={handleTabKeyDown}
                className={cn(
                  'relative rounded-xl py-2.5 text-xs font-semibold transition-colors',
                  mode === 'code'
                    ? 'text-zinc-950'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                )}
              >
                {mode === 'code' ? (
                  <motion.span
                    layoutId="authModePill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="pointer-events-none absolute inset-0 rounded-xl bg-amber-400 shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">验证码免密登录 / 注册</span>
              </button>
            </div>
          ) : null}

          {showLocalEntry ? (
            <form
              ref={formRef}
              id={`${formId}-form`}
              className="mt-6 space-y-5"
              role={intent === 'login' && !passwordSetupToken ? 'tabpanel' : undefined}
              aria-labelledby={intent === 'login' && !passwordSetupToken ? activeTabId : undefined}
              onSubmit={submit}
              noValidate
            >
              {!passwordSetupToken ? (
                <div>
                  <label
                    htmlFor={`${formId}-email`}
                    className="mb-2 block text-xs font-medium text-[var(--u-text-2)]"
                  >
                    工作或个人邮箱
                  </label>
                  <input
                    id={`${formId}-email`}
                    data-auth-field="email"
                    className={cn(loginClasses.inputBase, errors.email && loginClasses.inputInvalid)}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    placeholder="name@studio.com"
                    disabled={busy || sending}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? `${formId}-email-error` : undefined}
                    onChange={(event) => {
                      const nextEmail = event.target.value
                      if (normalizeLoginEmail(nextEmail) !== normalizeLoginEmail(email)) {
                        setCode('')
                        setCodeSent(false)
                      }
                      setEmail(nextEmail)
                      clearFieldError('email')
                    }}
                  />
                  {errors.email ? (
                    <p id={`${formId}-email-error`} className={loginClasses.fieldError} role="alert">
                      {errors.email}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {isUnifiedLogin ? (
                <div className="min-h-[72px]">
                  <AnimatePresence mode="wait" initial={false}>
                    {mode === 'password' ? (
                      <motion.div
                        key="pwd-field"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                      >
                        <div className="mb-2 flex h-5 items-center justify-between">
                          <label
                            htmlFor={`${formId}-password`}
                            className="block text-xs font-medium text-[var(--u-text-2)]"
                          >
                            账户密码
                          </label>
                          <div className="flex items-center gap-2.5 text-xs">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => changeMode('code')}
                              className="font-medium text-[var(--u-accent-text)] hover:underline"
                            >
                              用验证码免密登录
                            </button>
                            <span className="text-[var(--u-faint)]">·</span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => changeIntent('reset')}
                              className="text-[var(--u-muted)] hover:text-[var(--u-text)] hover:underline"
                            >
                              忘记密码？
                            </button>
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            id={`${formId}-password`}
                            data-auth-field="password"
                            className={cn(
                              loginClasses.inputBase,
                              'pr-11',
                              errors.password && loginClasses.inputInvalid,
                            )}
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            placeholder={copy.passwordPlaceholder}
                            disabled={busy}
                            aria-invalid={Boolean(errors.password)}
                            aria-describedby={errors.password ? `${formId}-password-error` : undefined}
                            onChange={(event) => {
                              setPassword(event.target.value)
                              clearFieldError('password')
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((visible) => !visible)}
                            aria-label={showPassword ? '隐藏密码' : '显示密码'}
                            aria-pressed={showPassword}
                            className="absolute inset-y-0 right-2.5 inline-flex items-center justify-center px-1.5 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                          >
                            {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                          </button>
                        </div>
                        {errors.password ? (
                          <p id={`${formId}-password-error`} className={loginClasses.fieldError} role="alert">
                            {errors.password}
                          </p>
                        ) : null}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="otp-field"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                      >
                        <div className="mb-2 flex h-5 items-center justify-between">
                          <label
                            htmlFor={`${formId}-code`}
                            className="block text-xs font-medium text-[var(--u-text-2)]"
                          >
                            6 位动态验证码（新邮箱自动注册）
                          </label>
                          {codeSent && effectiveCooldown > 0 && !errors.code ? (
                            <span
                              id={`${formId}-code-notice`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--u-emerald-text)]"
                            >
                              <Check size={12} aria-hidden="true" />
                              验证码已发送至邮箱
                            </span>
                          ) : null}
                        </div>
                        <div className="flex gap-2.5">
                          <input
                            id={`${formId}-code`}
                            data-auth-field="code"
                            className={cn(
                              loginClasses.inputBase,
                              'flex-1 font-mono tracking-widest',
                              errors.code && loginClasses.inputInvalid,
                            )}
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            pattern="[0-9]*"
                            maxLength={6}
                            value={code}
                            placeholder="输入 6 位数字"
                            disabled={busy}
                            aria-invalid={Boolean(errors.code)}
                            aria-describedby={
                              errors.code
                                ? `${formId}-code-error`
                                : codeSent
                                  ? `${formId}-code-notice`
                                  : undefined
                            }
                            onChange={(event) => {
                              setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                              clearFieldError('code')
                            }}
                          />
                          <button
                            type="button"
                            disabled={presentation.sendCodeDisabled}
                            onClick={() => void sendCode()}
                            className="h-11 shrink-0 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-4 text-xs font-semibold text-[var(--u-accent-text)] transition-all hover:brightness-95 disabled:opacity-55"
                          >
                            {sending ? (
                              <LoaderCircle className="mx-auto animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />
                            ) : effectiveCooldown > 0 ? (
                              `已发送 (${effectiveCooldown}s)`
                            ) : (
                              '获取验证码'
                            )}
                          </button>
                        </div>
                        {errors.code ? (
                          <p id={`${formId}-code-error`} className={loginClasses.fieldError} role="alert">
                            {errors.code}
                          </p>
                        ) : null}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <>
                  {presentation.showCode ? (
                    <div>
                      <div className="mb-2 flex h-5 items-center justify-between">
                        <label
                          htmlFor={`${formId}-code`}
                          className="block text-xs font-medium text-[var(--u-text-2)]"
                        >
                          {intent === 'reset' ? '重置验证码' : '6 位动态验证码'}
                        </label>
                        {codeSent && effectiveCooldown > 0 && !errors.code ? (
                          <span
                            id={`${formId}-code-notice`}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--u-emerald-text)]"
                          >
                            <Check size={12} aria-hidden="true" />
                            验证码已发送，请查看邮箱
                          </span>
                        ) : null}
                      </div>
                      <div className="flex gap-2.5">
                        <input
                          id={`${formId}-code`}
                          data-auth-field="code"
                          className={cn(
                            loginClasses.inputBase,
                            'flex-1 font-mono tracking-widest',
                            errors.code && loginClasses.inputInvalid,
                          )}
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]*"
                          maxLength={6}
                          value={code}
                          placeholder={copy.codePlaceholder}
                          disabled={busy}
                          aria-invalid={Boolean(errors.code)}
                          aria-describedby={
                            errors.code
                              ? `${formId}-code-error`
                              : codeSent
                                ? `${formId}-code-notice`
                                : undefined
                          }
                          onChange={(event) => {
                            setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                            clearFieldError('code')
                          }}
                        />
                        <button
                          type="button"
                          disabled={presentation.sendCodeDisabled}
                          onClick={() => void sendCode()}
                          className="h-11 shrink-0 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-4 text-xs font-semibold text-[var(--u-accent-text)] transition-all hover:brightness-95 disabled:opacity-55"
                        >
                          {sending ? (
                            <LoaderCircle className="mx-auto animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />
                          ) : (
                            presentation.sendCodeLabel
                          )}
                        </button>
                      </div>
                      {errors.code ? (
                        <p id={`${formId}-code-error`} className={loginClasses.fieldError} role="alert">
                          {errors.code}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {presentation.showNewPassword ? (
                    <div>
                      <label
                        htmlFor={`${formId}-new-password`}
                        className="mb-2 block text-xs font-medium text-[var(--u-text-2)]"
                      >
                        新密码（至少 8 位字符）
                      </label>
                      <div className="relative">
                        <input
                          id={`${formId}-new-password`}
                          data-auth-field="newPassword"
                          className={cn(
                            loginClasses.inputBase,
                            'pr-11',
                            errors.newPassword && loginClasses.inputInvalid,
                          )}
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={newPassword}
                          placeholder={copy.resetPasswordPlaceholder}
                          disabled={busy}
                          aria-invalid={Boolean(errors.newPassword)}
                          aria-describedby={errors.newPassword ? `${formId}-new-password-error` : undefined}
                          onChange={(event) => {
                            setNewPassword(event.target.value)
                            clearFieldError('newPassword')
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((visible) => !visible)}
                          aria-label={showNewPassword ? '隐藏新密码' : '显示新密码'}
                          aria-pressed={showNewPassword}
                          className="absolute inset-y-0 right-2.5 inline-flex items-center justify-center px-1.5 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                        >
                          {showNewPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                        </button>
                      </div>
                      {errors.newPassword ? (
                        <p id={`${formId}-new-password-error`} className={loginClasses.fieldError} role="alert">
                          {errors.newPassword}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {presentation.showPasswordConfirmation ? (
                    <div>
                      <label
                        htmlFor={`${formId}-confirm-password`}
                        className="mb-2 block text-xs font-medium text-[var(--u-text-2)]"
                      >
                        确认新密码
                      </label>
                      <div className="relative">
                        <input
                          id={`${formId}-confirm-password`}
                          data-auth-field="confirmPassword"
                          className={cn(
                            loginClasses.inputBase,
                            errors.confirmPassword && loginClasses.inputInvalid,
                          )}
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          placeholder="再次输入新密码"
                          disabled={busy}
                          aria-invalid={Boolean(errors.confirmPassword)}
                          aria-describedby={errors.confirmPassword ? `${formId}-confirm-password-error` : undefined}
                          onChange={(event) => {
                            setConfirmPassword(event.target.value)
                            clearFieldError('confirmPassword')
                          }}
                        />
                      </div>
                      {errors.confirmPassword ? (
                        <p id={`${formId}-confirm-password-error`} className={loginClasses.fieldError} role="alert">
                          {errors.confirmPassword}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}

              {formError ? (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-500"
                >
                  {formError}
                </motion.div>
              ) : null}

              <button
                type="submit"
                disabled={presentation.submitDisabled}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-sm font-semibold text-zinc-950 shadow-[0_12px_28px_-8px_rgba(245,158,11,0.5)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
              >
                {busy ? (
                  <LoaderCircle className="animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />
                ) : (
                  <LockKey size={16} weight="bold" />
                )}
                <span>{submitButtonText}</span>
              </button>
            </form>
          ) : null}

          {!passwordSetupToken && availability.showOIDCLogin ? (
            <div>
              {showLocalEntry ? (
                <div className="my-6 flex items-center gap-3 text-xs text-[var(--u-faint)]">
                  <div className="h-px flex-1 bg-[var(--u-border)]" />
                  <span>或通过企业统一身份认证</span>
                  <div className="h-px flex-1 bg-[var(--u-border)]" />
                </div>
              ) : null}
              <button
                type="button"
                onClick={startOIDCLogin}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-xs font-medium text-[var(--u-text)] transition-colors hover:border-[var(--u-cyan-border)] hover:bg-[var(--u-surface-hover)]"
              >
                <ShieldCheck size={16} className="text-[var(--u-cyan-text)]" />
                <span>{availability.oidcLoginLabel}</span>
              </button>
            </div>
          ) : null}

          {!passwordSetupToken && availability.showRegistrationEntry ? <p className={loginClasses.footer}>
            {mode === 'code' ? '已有密码账户？' : '还没有账户？'}{' '}
            <button type="button" className={loginClasses.footerAction} disabled={busy || sending} onClick={() => changeMode(mode === 'code' ? 'password' : 'code')}>
              {mode === 'code' ? '切回密码登录' : '用邮箱验证码一键注册 / 登录'}
            </button>
          </p> : null}
        </div>
      </section>
    </main>
  )
}
