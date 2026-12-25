import React, { useCallback, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { AnimatePresence, motion } from 'motion/react'
import {
  BookOpenText,
  Compass,
  FolderSimpleStar,
  GlobeHemisphereWest,
  MagicWand,
  Moon,
  ShieldStar,
  SignOut,
  Sparkle,
  Sun,
} from '@phosphor-icons/react'
import { IntroCurtain } from './components/IntroCurtain'
import {
  AssetGroup,
  formatCredits,
  INITIAL_ASSET_GROUPS,
  INITIAL_STUDIO_ASSETS,
  StudioAsset,
  UserRoute,
} from './data/mockData'
import { AuthView, LandingView, PrismBrandMark } from './user/LandingAndAuth'
import {
  DocsView,
  GalleryView,
  UnifiedMediaDrawer,
  WorkbenchView,
} from './user/StudioAndDocs'
import { InfiniteCanvasView } from './user/InfiniteCanvasView'
import { AdminConsoleView } from './admin/AdminConsoleView'
import './styles.css'

function MikikoRedesignPrototypeApp() {
  const [introOpen, setIntroOpen] = useState(true)
  const [portal, setPortal] = useState<'user' | 'admin'>('user')
  const [userRoute, setUserRoute] = useState<UserRoute>('landing')
  const [userTheme, setUserTheme] = useState<'dark' | 'light'>('dark')

  const [balancePoints, setBalancePoints] = useState(7181.8)
  const [assets, setAssets] = useState<StudioAsset[]>(INITIAL_STUDIO_ASSETS)
  const [groups, setGroups] = useState<AssetGroup[]>(INITIAL_ASSET_GROUPS)
  const [activeDrawerAssetId, setActiveDrawerAssetId] = useState<string | null>(
    null
  )
  const [prefillAsset, setPrefillAsset] = useState<{
    asset: StudioAsset
    forceVideoFirstFrame?: boolean
  } | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const notify = useCallback((msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 2800)
  }, [])

  const toggleUserTheme = useCallback(() => {
    setUserTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      return next
    })
  }, [])

  const handleCompleteIntro = useCallback(() => {
    setIntroOpen(false)
  }, [])

  const handleCreateAsset = (draft: StudioAsset) => {
    setAssets((prev) => [draft, ...prev])
    setBalancePoints((b) =>
      Math.max(0, Number((b - draft.costPoints).toFixed(1)))
    )
    notify(`任务已提交主路由队列 · 预扣 ${formatCredits(draft.costPoints)}`)

    window.setTimeout(() => {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === draft.id ? { ...a, status: 'rendering', progress: 42 } : a
        )
      )
    }, 600)

    window.setTimeout(() => {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === draft.id ? { ...a, status: 'rendering', progress: 84 } : a
        )
      )
    }, 1350)

    window.setTimeout(() => {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === draft.id ? { ...a, status: 'completed', progress: 100 } : a
        )
      )
      notify(`✦ 「${draft.title}」已完成高清显影并归档至项目资产库`)
    }, 2150)
  }

  const handleCreateGroup = (name: string) => {
    const palette = ['#F59E0B', '#0891B2', '#8B5CF6', '#10B981', '#F43F5E']
    const newGroup: AssetGroup = {
      id: `grp-${Date.now()}`,
      name,
      color: palette[groups.length % palette.length],
      totalCount: 0,
    }
    setGroups((prev) => [...prev, newGroup])
    notify(`已创建持久化资产分组「${name}」`)
  }

  const handleChangeGroup = (assetId: string, groupId: string) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, groupId } : a))
    )
    const targetName = groups.find((g) => g.id === groupId)?.name || '分组'
    notify(`已将资产移动至「${targetName}」`)
  }

  const handleBatchMoveGroup = (assetIds: string[], groupId: string) => {
    setAssets((prev) =>
      prev.map((a) => (assetIds.includes(a.id) ? { ...a, groupId } : a))
    )
    const targetName = groups.find((g) => g.id === groupId)?.name || '分组'
    notify(`已批量将 ${assetIds.length} 项资产归入「${targetName}」`)
  }

  const handleToggleStar = (assetId: string) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, starred: !a.starred } : a))
    )
  }

  const activeDrawerAsset =
    assets.find((a) => a.id === activeDrawerAssetId) || null

  const isStudioAppShell =
    portal === 'user' && userRoute !== 'landing' && userRoute !== 'login'

  const userThemeClass =
    userTheme === 'light' ? 'user-theme-light' : 'user-theme-dark'

  return (
    <div className="relative flex min-h-[100dvh] flex-col">
      <div className="prism-grain" aria-hidden="true" />

      {/* 0. Zero-Occlusion Top Prototype Experience Ribbon */}
      <div className="sticky top-0 z-[45] flex h-10 items-center justify-between gap-3 border-b border-white/10 bg-[#040508]/95 px-4 text-xs text-zinc-200 backdrop-blur-xl">
        <div className="hidden items-center gap-2 text-[11px] font-mono text-zinc-400 lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          <span>MIKIKO REDESIGN // OBSIDIAN DARK + ALABASTER QUARTZ LIGHT</span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-1.5 overflow-x-auto lg:flex-initial">
          <button
            type="button"
            onClick={() => {
              setPortal('user')
              setUserRoute('landing')
            }}
            className={`rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
              portal === 'user' && userRoute === 'landing'
                ? 'bg-amber-400 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            企业官网
          </button>
          <button
            type="button"
            onClick={() => {
              setPortal('user')
              setUserRoute('login')
            }}
            className={`rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
              portal === 'user' && userRoute === 'login'
                ? 'bg-amber-400 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            登录页
          </button>
          <button
            type="button"
            onClick={() => {
              setPortal('user')
              setUserRoute('workbench')
            }}
            className={`rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
              portal === 'user' &&
              (userRoute === 'workbench' ||
                userRoute === 'canvas' ||
                userRoute === 'gallery' ||
                userRoute === 'docs')
                ? 'bg-amber-400 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            创作工作台 & 画布
          </button>

          {portal === 'user' && (
            <button
              type="button"
              onClick={toggleUserTheme}
              className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-3 py-1 font-medium whitespace-nowrap text-cyan-200 hover:bg-cyan-400/25"
            >
              {userTheme === 'dark' ? (
                <>
                  <Sun size={13} className="text-amber-300" />
                  切换用户端亮色
                </>
              ) : (
                <>
                  <Moon size={13} className="text-cyan-200" />
                  切回黑曜石暗色
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setPortal('admin')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
              portal === 'admin'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <ShieldStar size={13} />
            管理端后台
          </button>
          <button
            type="button"
            onClick={() => {
              setPortal('user')
              setUserRoute('landing')
              setIntroOpen(true)
            }}
            title="重新播放华丽开场帷幕过场动画"
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 whitespace-nowrap text-amber-300 hover:bg-amber-400/20"
          >
            <Sparkle size={12} weight="fill" />
            重播开场
          </button>
        </div>
      </div>

      {/* 1. Cinematic Curtain Intro Overlay (Adapts to Dark Obsidian or Light Quartz!) */}
      <IntroCurtain
        open={introOpen}
        themeMode={userTheme}
        onComplete={handleCompleteIntro}
      />

      {/* 2. Main Portal Renderer */}
      <AnimatePresence mode="wait">
        {portal === 'admin' ? (
          <motion.div
            key="admin-portal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
          >
            <AdminConsoleView
              onSwitchToUser={() => setPortal('user')}
              onNotify={notify}
            />
          </motion.div>
        ) : (
          <motion.div
            key="user-portal"
            initial={{ opacity: 0, scale: introOpen ? 1.02 : 1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className={`${userThemeClass} min-h-[calc(100dvh-40px)] bg-[var(--u-bg)] text-[var(--u-text)] transition-colors duration-300`}
          >
            {/* Studio App Topbar for Workbench / Canvas / Gallery / Docs */}
            {isStudioAppShell && (
              <header className="sticky top-10 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--u-border)] bg-[var(--u-glass)] px-5 backdrop-blur-xl">
                <div className="flex items-center gap-6">
                  <button
                    type="button"
                    onClick={() => setUserRoute('landing')}
                    className="text-left"
                  >
                    <PrismBrandMark size="sm" />
                  </button>

                  <nav className="hidden items-center gap-1 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1 md:flex">
                    {(
                      [
                        {
                          id: 'workbench',
                          label: '生图 / 生视频操作台',
                          icon: MagicWand,
                        },
                        {
                          id: 'canvas',
                          label: '无限节点画布',
                          icon: Compass,
                        },
                        {
                          id: 'gallery',
                          label: '分组资产金库',
                          icon: FolderSimpleStar,
                        },
                        {
                          id: 'docs',
                          label: '开发者与 API',
                          icon: BookOpenText,
                        },
                      ] as const
                    ).map((nav) => {
                      const Icon = nav.icon
                      const active = userRoute === nav.id
                      return (
                        <button
                          key={nav.id}
                          type="button"
                          onClick={() => setUserRoute(nav.id)}
                          className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'text-zinc-950 font-semibold'
                              : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="studioShellNavPill"
                              transition={{
                                type: 'spring',
                                stiffness: 400,
                                damping: 32,
                              }}
                              className="absolute inset-0 rounded-xl bg-amber-400 shadow-sm"
                            />
                          )}
                          <Icon size={14} className="relative z-10" />
                          <span className="relative z-10">{nav.label}</span>
                        </button>
                      )
                    })}
                  </nav>
                </div>

                {/* Unified Points Balance, Theme Switcher & Quick Portal Controls */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={toggleUserTheme}
                    title="切换黑曜石暗色 / 皓白石英亮色"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 py-1.5 text-xs font-medium text-[var(--u-text-2)] hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
                  >
                    {userTheme === 'dark' ? (
                      <>
                        <Sun size={14} className="text-amber-400" />
                        <span className="hidden sm:inline">皓白亮色</span>
                      </>
                    ) : (
                      <>
                        <Moon size={14} className="text-amber-600" />
                        <span className="hidden sm:inline">黑曜暗色</span>
                      </>
                    )}
                  </button>

                  <div
                    title={formatCredits(balancePoints, 'tiered')}
                    className="flex items-center gap-2 rounded-full border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-3.5 py-1.5 text-xs"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    <span className="tabular-nums font-mono font-semibold text-[var(--u-accent-text)]">
                      {formatCredits(balancePoints)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setUserRoute('landing')}
                    className="hidden items-center gap-1.5 rounded-full border border-[var(--u-border)] bg-[var(--u-surface)] px-3 py-1.5 text-xs text-[var(--u-text-2)] hover:text-[var(--u-text)] sm:inline-flex"
                  >
                    <GlobeHemisphereWest size={14} />
                    企业官网
                  </button>

                  <button
                    type="button"
                    onClick={() => setUserRoute('login')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-xs font-bold text-[var(--u-accent-text)] hover:border-amber-500"
                    title="893721708@qq.com (点击切换登录页预览)"
                  >
                    <SignOut size={14} />
                  </button>
                </div>
              </header>
            )}

            {/* Route Content */}
            <AnimatePresence mode="wait">
              <motion.div
                key={userRoute}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {userRoute === 'landing' && (
                  <LandingView
                    themeMode={userTheme}
                    onToggleTheme={toggleUserTheme}
                    onNavigate={(r) => setUserRoute(r)}
                    onReplayIntro={() => setIntroOpen(true)}
                  />
                )}
                {userRoute === 'login' && (
                  <AuthView
                    themeMode={userTheme}
                    onAuthenticated={() => {
                      setUserRoute('workbench')
                      notify('欢迎回到 Mikiko Studio · 会话自动无感续期已激活')
                    }}
                    onBackToLanding={() => setUserRoute('landing')}
                  />
                )}
                {userRoute === 'workbench' && (
                  <WorkbenchView
                    assets={assets}
                    balancePoints={balancePoints}
                    onCreateAsset={handleCreateAsset}
                    onSelectAsset={(a) => setActiveDrawerAssetId(a.id)}
                    prefillAsset={prefillAsset}
                    clearPrefill={() => setPrefillAsset(null)}
                  />
                )}
                {userRoute === 'canvas' && <InfiniteCanvasView />}
                {userRoute === 'gallery' && (
                  <GalleryView
                    assets={assets}
                    groups={groups}
                    onCreateGroup={handleCreateGroup}
                    onSelectAsset={(a) => setActiveDrawerAssetId(a.id)}
                    onBatchMoveGroup={handleBatchMoveGroup}
                  />
                )}
                {userRoute === 'docs' && <DocsView />}
              </motion.div>
            </AnimatePresence>

            {/* 3. Unified Image & Video Detail Drawer (Inside userThemeClass so it inherits Dark/Light tokens!) */}
            <UnifiedMediaDrawer
              asset={activeDrawerAsset}
              groups={groups}
              onClose={() => setActiveDrawerAssetId(null)}
              onReuseParams={(asset) => {
                setActiveDrawerAssetId(null)
                setPrefillAsset({ asset })
                setPortal('user')
                setUserRoute('workbench')
                notify('已完整回填该作品的模型、提示词与画幅比例')
              }}
              onSendToVideoFirstFrame={(asset) => {
                setActiveDrawerAssetId(null)
                setPrefillAsset({ asset, forceVideoFirstFrame: true })
                setPortal('user')
                setUserRoute('workbench')
                notify('已将该作品挂载至 Seedance 2.5 首帧生视频槽位')
              }}
              onSendToCanvas={() => {
                setActiveDrawerAssetId(null)
                setPortal('user')
                setUserRoute('canvas')
                notify('已将资产节点推入无限创意画布')
              }}
              onChangeGroup={handleChangeGroup}
              onToggleStar={handleToggleStar}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. Non-Intrusive Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            className="fixed top-14 left-1/2 z-[90] -translate-x-1/2 rounded-full border border-amber-400/40 bg-[#0e121d]/96 px-5 py-2 text-xs font-medium whitespace-nowrap text-zinc-100 shadow-2xl backdrop-blur-xl"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MikikoRedesignPrototypeApp />
  </React.StrictMode>
)
