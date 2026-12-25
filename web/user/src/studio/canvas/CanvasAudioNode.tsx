import React, { useEffect, useRef, useState } from 'react'
import {
  FolderOpen,
  Music2,
  Pause,
  Play,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { cn } from '../../../../shared/classnames'
import { StudioBorderlessTextarea } from '../StudioBorderlessTextarea'

export type AudioDraftMode = 'tts' | 'bgm' | 'sfx'

const AUDIO_QUICK_PRESETS: Record<AudioDraftMode, string[]> = {
  tts: [
    '清冷克制的青年男声旁白，语速舒缓沉稳，富有电影故事独白质感',
    '温柔知性的女声画外音，娓娓道来，尾音自然呼吸停顿',
    '充满悬疑压迫感的低沉预告片旁白，字句铿锵有力',
  ],
  bgm: [
    '深邃空灵的合成器铺底配大提琴慢板独奏，电影级悬疑氛围配乐',
    '盛唐国风琵琶与箫声交织现代史诗弦乐，大气磅礴',
    '轻柔治愈的木吉他与钢琴环境轻音乐，温暖午后阳光感',
  ],
  sfx: [
    '夜雨滴落青石板与屋檐水滴声，伴随远处低沉闷雷',
    '沉稳规律的皮靴脚步声在空旷石质长廊中回响',
    '金属机械齿轮精密咬合转动与微弱能量脉冲嗡鸣声',
  ],
}

function formatAudioDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00'
  const total = Math.floor(sec)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const WAVE_BARS = [
  0.32, 0.58, 0.45, 0.82, 0.94, 0.64, 0.48, 0.76, 0.98, 0.72, 0.54, 0.88, 0.67, 0.42,
  0.79, 0.91, 0.62, 0.49, 0.85, 0.73, 0.56, 0.93, 0.68, 0.44, 0.77, 0.61, 0.46, 0.35,
]

export function CanvasAudioElementCard({
  title,
  audioSrc,
  waveformUrl,
  formatLabel,
  durationMs,
  draftMode = 'bgm',
  promptPreview,
  uploading,
  onUploadFiles,
  onOpenAssetLibrary,
}: {
  title: string
  audioSrc?: string
  waveformUrl?: string
  formatLabel?: string
  durationMs?: number
  draftMode?: AudioDraftMode
  promptPreview?: string
  uploading?: boolean
  onUploadFiles: (files: FileList | null) => void
  onOpenAssetLibrary: () => void
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [waveBroken, setWaveBroken] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(durationMs ? durationMs / 1000 : 0)

  useEffect(() => {
    if (durationMs && durationMs > 0 && duration === 0) {
      setDuration(durationMs / 1000)
    }
  }, [duration, durationMs])

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    const el = audioRef.current
    if (!el || !audioSrc) return
    if (el.paused) {
      void el
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false))
    } else {
      el.pause()
      setPlaying(false)
    }
  }

  if (!audioSrc) {
    const modeLabel =
      draftMode === 'tts' ? '配音旁白' : draftMode === 'sfx' ? '环境音效' : '音乐配乐'
    return (
      <div
        data-canvas-audio-empty
        className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#1f1b29] via-[#191b23] to-[#15171e] p-4"
      >
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
          hidden
          onChange={(e) => {
            const files = e.target.files
            if (files?.length) onUploadFiles(files)
            e.currentTarget.value = ''
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200">
            <Music2 size={12} />
            <span>音频节点 · {modeLabel}</span>
          </span>
          <span className="font-mono text-[10.5px] text-zinc-400">MP3 / WAV / M4A</span>
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300">
          {promptPreview?.trim()
            ? promptPreview
            : '支持上传或从资产库加载已有音频在线播放并连入视频/剪辑器；底部面板已预留 AI 配音与配乐提示词配置。'}
        </p>

        <div className="flex items-center gap-2" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            disabled={uploading}
            onClick={(e) => {
              e.stopPropagation()
              fileRef.current?.click()
            }}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 ring-1 ring-rose-400/35 transition hover:bg-rose-500/30 disabled:opacity-50"
          >
            <Upload size={13} />
            <span>{uploading ? '上传处理中…' : '上传音频文件'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenAssetLibrary()
            }}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-3 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.13]"
          >
            <FolderOpen size={13} className="text-amber-300" />
            <span>资产库</span>
          </button>
        </div>
      </div>
    )
  }

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0

  return (
    <div
      data-canvas-audio-player
      className="relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#231926] via-[#171922] to-[#12141b] p-4"
    >
      <audio
        ref={audioRef}
        src={audioSrc}
        preload="metadata"
        muted={muted}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration)
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setCurrentTime(0)
        }}
      />

      {/* Top Metadata Strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-6 items-center gap-1 rounded-lg bg-rose-500/20 px-2 font-mono text-[10.5px] font-bold text-rose-200 ring-1 ring-rose-400/30">
            <Waves size={11} />
            <span>{(formatLabel || 'AUDIO').toUpperCase()}</span>
          </span>
          <span className="truncate text-xs font-medium text-zinc-200">{title}</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            setMuted((m) => !m)
          }}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
          title={muted ? '取消静音' : '静音'}
        >
          {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      </div>

      {/* Center Interactive Waveform Bars */}
      <div className="relative flex h-14 items-center gap-1 px-1">
        {waveformUrl && !waveBroken ? (
          <img
            src={waveformUrl}
            alt=""
            draggable={false}
            onError={() => setWaveBroken(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-30"
          />
        ) : null}
        <div className="relative z-10 flex h-11 w-full items-center justify-between gap-[3px]">
          {WAVE_BARS.map((heightPct, idx) => {
            const barPos = idx / WAVE_BARS.length
            const active = barPos <= progressRatio
            return (
              <span
                key={idx}
                style={{
                  height: `${Math.max(18, Math.round(heightPct * 100))}%`,
                }}
                className={cn(
                  'flex-1 rounded-full transition-colors duration-150',
                  active
                    ? 'bg-gradient-to-t from-rose-500 to-amber-300 shadow-[0_0_8px_rgba(251,113,133,0.55)]'
                    : 'bg-white/15',
                )}
              />
            )
          })}
        </div>
      </div>

      {/* Bottom Transport Controls & Scrubber */}
      <div
        className="flex items-center gap-3"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          data-audio-play-toggle
          onClick={togglePlay}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 to-amber-400 text-zinc-950 shadow-[0_6px_20px_rgba(244,63,94,0.45)] transition hover:scale-105"
        >
          {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="ml-0.5" />}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.05}
          value={Math.min(currentTime, Math.max(0.1, duration))}
          onChange={(e) => {
            const next = Number(e.target.value)
            setCurrentTime(next)
            if (audioRef.current) {
              audioRef.current.currentTime = next
            }
          }}
          className="h-1.5 flex-1 cursor-pointer accent-rose-400"
          aria-label="音频播放进度"
        />

        <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-300">
          {formatAudioDuration(currentTime)} / {formatAudioDuration(duration)}
        </span>
      </div>
    </div>
  )
}

/**
 * Floating bottom Audio Creation Checklist (shown when an uncreated `audio_v2` node is selected).
 * Supports loading local/vault audio immediately + reserves structured TTS / BGM / SFX prompt authoring!
 */
export function CanvasAudioChecklist({
  screenX,
  screenY,
  nodeId,
  draft,
  uploading,
  onPatchDraft,
  onUploadAudioFiles,
  onOpenAssetLibrary,
}: {
  screenX: number
  screenY: number
  nodeId: string
  draft: Record<string, unknown>
  uploading: boolean
  onPatchDraft: (patch: Record<string, unknown>, recordUndo?: boolean) => void
  onUploadAudioFiles: (files: FileList | null) => void
  onOpenAssetLibrary: () => void
}) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const mode = (['tts', 'bgm', 'sfx'].includes(String(draft.mode))
    ? String(draft.mode)
    : 'bgm') as AudioDraftMode
  const promptText = String(draft.prompt_template ?? '')
  const voicePreset = String(draft.voice_preset ?? 'auto')
  const durationSec = Number(draft.duration_seconds ?? 15)

  const panelW = Math.min(580, window.innerWidth - 32)
  const clampedLeft = Math.min(
    window.innerWidth - panelW / 2 - 16,
    Math.max(panelW / 2 + 16, screenX),
  )
  const clampedTop = Math.min(window.innerHeight - 310, Math.max(72, screenY + 14))

  return (
    <div
      data-canvas-hud
      data-canvas-audio-checklist
      style={{ left: clampedLeft, top: clampedTop, width: panelW }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-30 -translate-x-1/2 rounded-3xl border border-white/12 bg-[#171920]/95 p-4 text-zinc-100 shadow-[0_28px_80px_rgba(0,0,0,0.72)] backdrop-blur-2xl"
    >
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
        hidden
        onChange={(e) => {
          const files = e.target.files
          if (files?.length) onUploadAudioFiles(files)
          e.currentTarget.value = ''
        }}
      />

      {/* Mode Tabs + Import Buttons */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/10 bg-black/35 p-1">
          {(
            [
              { id: 'tts', label: '配音旁白' },
              { id: 'bgm', label: '音乐配乐' },
              { id: 'sfx', label: '环境音效' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onPatchDraft({ mode: tab.id })}
              className={cn(
                'rounded-lg px-3 py-1 text-xs font-semibold transition',
                mode === tab.id
                  ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/40'
                  : 'text-zinc-400 hover:text-zinc-200',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/25 disabled:opacity-50"
          >
            <Upload size={12} />
            <span>{uploading ? '上传中…' : '+ 上传本地音频'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAssetLibrary}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
          >
            <FolderOpen size={12} className="text-amber-300" />
            <span>从资产库载入</span>
          </button>
        </div>
      </div>

      {/* Borderless Prompt Input */}
      <div className="rounded-2xl bg-black/25 px-3.5 py-2.5">
        <StudioBorderlessTextarea
          key={nodeId}
          value={promptText}
          onValueChange={(val) => onPatchDraft({ prompt_template: val }, false)}
          minRows={3}
          maxRows={6}
          placeholder={
            mode === 'tts'
              ? '输入配音台词或旁白文本，后续接入语音合成模型后可直接一键生成…'
              : mode === 'sfx'
                ? '描述画面所需的环境声、动作拟音或氛围音效（如：夜雨青石板脚步声）…'
                : '描述配乐情绪、乐器编制、节奏快慢与影视风格…'
          }
          className="text-[13px] leading-relaxed text-zinc-100 placeholder:text-zinc-500"
        />

        {/* Quick Preset Chips */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
          <span className="text-[11px] text-zinc-500">快捷灵感：</span>
          {AUDIO_QUICK_PRESETS[mode].map((preset, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onPatchDraft({ prompt_template: preset })}
              className="max-w-[165px] truncate rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-zinc-300 hover:bg-white/[0.11] hover:text-white"
              title={preset}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Reserved Audio Model Parameter Bar */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'tts' ? (
            <select
              value={voicePreset}
              onChange={(e) => onPatchDraft({ voice_preset: e.target.value })}
              className="h-8 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="auto">音色：智能匹配</option>
              <option value="narrator_male">沉稳电影男声</option>
              <option value="narrator_female">清冷叙事女声</option>
              <option value="youth_hero">热血少年音色</option>
            </select>
          ) : (
            <select
              value={String(durationSec)}
              onChange={(e) => onPatchDraft({ duration_seconds: Number(e.target.value) })}
              className="h-8 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="10">目标时长：10 秒</option>
              <option value="15">目标时长：15 秒</option>
              <option value="30">目标时长：30 秒</option>
              <option value="60">目标时长：60 秒</option>
            </select>
          )}
          <span className="inline-flex items-center gap-1 rounded-xl border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[11px] text-amber-200">
            <Sparkles size={11} />
            <span>AI 音频模型通道已预留（提示词自动随画布保存）</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-400 to-amber-400 px-3.5 text-xs font-bold text-zinc-950 shadow-lg hover:brightness-110"
        >
          <Music2 size={13} />
          <span>选择音频文件加载</span>
        </button>
      </div>
    </div>
  )
}
