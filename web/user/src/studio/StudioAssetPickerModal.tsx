import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Film, Image as ImageIcon, Loader2, Music2, Search, X } from 'lucide-react'
import type { MediaAsset, MediaType } from '../../../shared/api-types'
import { userApi } from '../../../shared/user-api'
import { cn } from '../../../shared/classnames'
import { OverlayPortal } from '../ui/overlayPortal'

const AUDIO_THUMB_WAVE = [
  0.34, 0.62, 0.46, 0.85, 0.96, 0.66, 0.5, 0.78, 0.94, 0.68, 0.52, 0.88, 0.64, 0.44, 0.76, 0.58,
]

export function StudioAssetThumb({
  asset,
  token,
  className = '',
}: {
  asset: MediaAsset
  token?: string | null
  className?: string
}) {
  const [url, setUrl] = useState('')
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('')
  const [imgBroken, setImgBroken] = useState(false)

  useEffect(() => {
    let cancelled = false
    setUrl('')
    setVideoPreviewUrl('')
    setImgBroken(false)

    if (asset.media_type === 'audio') {
      void userApi
        .getMediaAssetAccess(asset.id, 'waveform')
        .then((proj) => {
          if (!cancelled) setUrl(userApi.mediaAssetUrl(proj.url, token))
        })
        .catch(() => {
          // Optional waveform derivative; stylized equalizer bars always render cleanly
        })
      return () => {
        cancelled = true
      }
    }

    if (asset.media_type === 'video') {
      void userApi
        .getMediaAssetAccess(asset.id, 'poster')
        .then((proj) => {
          if (!cancelled) setUrl(userApi.mediaAssetUrl(proj.url, token))
        })
        .catch(async () => {
          if (cancelled) return
          try {
            const fallback = await userApi.getMediaAssetAccess(asset.id, 'preview')
            if (!cancelled) setVideoPreviewUrl(userApi.mediaAssetUrl(fallback.url, token))
          } catch {
            // ignore
          }
        })
      return () => {
        cancelled = true
      }
    }

    void userApi
      .getMediaAssetAccess(asset.id, 'thumbnail')
      .then((proj) => {
        if (!cancelled) setUrl(userApi.mediaAssetUrl(proj.url, token))
      })
      .catch(async () => {
        if (cancelled) return
        try {
          const fallback = await userApi.getMediaAssetAccess(asset.id, 'preview')
          if (!cancelled) setUrl(userApi.mediaAssetUrl(fallback.url, token))
        } catch {
          // ignore
        }
      })
    return () => {
      cancelled = true
    }
  }, [asset.id, asset.media_type, token])

  // When a video poster <img> fails at load time, fall back to a muted first-frame <video>
  useEffect(() => {
    if (asset.media_type !== 'video' || !imgBroken || videoPreviewUrl) return undefined
    let cancelled = false
    void userApi
      .getMediaAssetAccess(asset.id, 'preview')
      .then((proj) => {
        if (!cancelled) setVideoPreviewUrl(userApi.mediaAssetUrl(proj.url, token))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [asset.id, asset.media_type, imgBroken, token, videoPreviewUrl])

  if (asset.media_type === 'audio') {
    const ext = (asset.container || asset.mime_type?.split('/')[1] || 'AUDIO').toUpperCase()
    return (
      <div
        data-studio-audio-thumb
        className={cn(
          'relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-[#261729] via-[#171923] to-[#11131a] p-3 text-rose-200',
          className,
        )}
      >
        {url && !imgBroken ? (
          <img
            src={url}
            alt=""
            draggable={false}
            onError={() => setImgBroken(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-25"
          />
        ) : null}
        <div className="relative z-10 flex h-9 w-4/5 max-w-[160px] items-center justify-between gap-1">
          {AUDIO_THUMB_WAVE.map((h, i) => (
            <span
              key={i}
              style={{ height: `${Math.round(h * 100)}%` }}
              className="flex-1 rounded-full bg-gradient-to-t from-rose-500/80 to-amber-300/90"
            />
          ))}
        </div>
        <span className="relative z-10 inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
          <Music2 size={11} />
          <span>{ext}</span>
        </span>
      </div>
    )
  }

  if (asset.media_type === 'video' && (!url || imgBroken)) {
    if (videoPreviewUrl) {
      return (
        <video
          src={`${videoPreviewUrl}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          className={cn('h-full w-full bg-black object-cover', className)}
        />
      )
    }
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-[var(--u-surface-2)] text-[var(--u-muted)]', className)}>
        <Film size={20} />
      </div>
    )
  }

  if (!url || imgBroken) {
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-[var(--u-surface-2)] text-[var(--u-muted)]', className)}>
        <ImageIcon size={20} />
      </div>
    )
  }

  return (
    <img
      src={url}
      alt={asset.name}
      draggable={false}
      onError={() => setImgBroken(true)}
      className={cn('h-full w-full object-cover', className)}
    />
  )
}

/**
 * StudioAssetPickerModal
 *
 * Centered clean-slate asset selector modal for importing images/videos/audio from the user's Asset Vault.
 */
export function StudioAssetPickerModal({
  open,
  projectId,
  token,
  mediaType = 'image',
  maxSelect = 1,
  title = '从资产库选择素材',
  onClose,
  onConfirm,
}: {
  open: boolean
  projectId: string
  token?: string | null
  mediaType?: MediaType | 'all'
  maxSelect?: number
  title?: string
  onClose: () => void
  onConfirm: (assets: MediaAsset[]) => void
}) {
  const [items, setItems] = useState<MediaAsset[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    if (!open || !projectId) return undefined
    let cancelled = false
    setSelectedIds([])
    setLoading(true)
    void userApi
      .listMediaAssets({
        project_id: projectId,
        media_type: mediaType === 'all' ? undefined : mediaType,
        keyword: query.trim() || undefined,
        limit: 60,
        sort_by: 'created_at',
        sort_order: 'desc',
      })
      .then((res) => {
        if (!cancelled) {
          setItems(res.items.filter((a) => a.status === 'ready' || a.status === 'ready_original'))
        }
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [mediaType, open, projectId, query])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, open])

  const toggleAsset = (asset: MediaAsset) => {
    if (maxSelect === 1) {
      onConfirm([asset])
      onClose()
      return
    }
    setSelectedIds((prev) => {
      if (prev.includes(asset.id)) return prev.filter((id) => id !== asset.id)
      if (prev.length >= maxSelect) return prev
      return [...prev, asset.id]
    })
  }

  return (
    <OverlayPortal>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={onClose}
            className="fixed inset-0 z-[155] grid place-items-center bg-black/65 p-4 backdrop-blur-md"
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-label={title}
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="flex max-h-[82dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] text-[var(--u-text)] shadow-2xl"
            >
              <header className="flex items-center justify-between gap-3 border-b border-[var(--u-border)] px-6 py-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--u-text)]">{title}</h2>
                  <p className="text-[11px] text-[var(--u-muted)]">
                    {maxSelect > 1 ? `最多可勾选 ${maxSelect} 项素材` : '点击任意素材即可直接载入'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="关闭素材选择器"
                  onClick={onClose}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:text-[var(--u-text)]"
                >
                  <X size={16} />
                </button>
              </header>

              <div className="border-b border-[var(--u-border)] px-6 py-3">
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--u-faint)]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索素材名称或分组…"
                    className="h-9 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] pr-3 pl-9 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="min-h-[240px] flex-1 overflow-y-auto p-6">
                {loading ? (
                  <div className="flex h-48 items-center justify-center gap-2 text-xs text-[var(--u-muted)]">
                    <Loader2 size={16} className="animate-spin text-amber-400" />
                    <span>正在读取项目资产库…</span>
                  </div>
                ) : items.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-xs text-[var(--u-muted)]">
                    <ImageIcon size={26} className="opacity-50" />
                    <span>当前项目下暂无可用素材</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
                    {items.map((asset) => {
                      const checked = selectedIds.includes(asset.id)
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() => toggleAsset(asset)}
                          className={cn(
                            'group relative flex flex-col overflow-hidden rounded-2xl border bg-[var(--u-surface-2)] text-left transition-all',
                            checked
                              ? 'border-amber-400 ring-2 ring-amber-400/30'
                              : 'border-[var(--u-border)] hover:border-[var(--u-border-strong)]',
                          )}
                        >
                          <div className="relative aspect-square w-full overflow-hidden">
                            <StudioAssetThumb
                              asset={asset}
                              token={token}
                              className="transition-transform duration-300 group-hover:scale-105"
                            />
                            {checked ? (
                              <span className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-zinc-950 shadow">
                                <Check size={12} strokeWidth={2.5} />
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate px-2.5 py-1.5 text-[11px] font-medium text-[var(--u-text)]">
                            {asset.name}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {maxSelect > 1 ? (
                <footer className="flex items-center justify-between border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] px-6 py-3.5">
                  <span className="text-xs text-[var(--u-muted)]">
                    已选 {selectedIds.length} / {maxSelect}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="h-9 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-3.5 text-xs text-[var(--u-muted)] hover:text-[var(--u-text)]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={selectedIds.length === 0}
                      onClick={() => {
                        const chosen = items.filter((a) => selectedIds.includes(a.id))
                        onConfirm(chosen)
                        onClose()
                      }}
                      className="h-9 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950 disabled:opacity-45"
                    >
                      确认导入 ({selectedIds.length})
                    </button>
                  </div>
                </footer>
              ) : null}
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </OverlayPortal>
  )
}
