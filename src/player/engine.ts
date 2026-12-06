import { thumbnail } from '../lib/ids'
import { localPlayUrl } from '../lib/offline'
import { refreshInstances, resolveAudio, resolvePicture, rankedInstances, streamExpiry } from '../lib/streams'
import { shouldPromptHandoff, watchChunk, type YoutubeHandoff } from '../lib/youtube-handoff'
import { indexAfterEnd, indexAfterNext, indexAfterPrev, moveItem, shuffledAround } from '../lib/queue'
import type { AudioQuality, RepeatMode, Track } from '../types'

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const

export type PlayStatus = 'idle' | 'loading' | 'playing' | 'paused'

export type PlayerSnapshot = {
  queue: string[]
  index: number
  trackId: string | null
  shuffle: boolean
  repeat: RepeatMode
  speed: number
  status: PlayStatus
  position: number
  duration: number
  buffered: number
  mode: 'audio' | 'video' | 'embed' | null
  directMiss: boolean
  videoOpen: boolean
  sleepUntil: number | null
  sleepEndOfTrack: boolean
  handoff: YoutubeHandoff | null
  handoffPrompt: boolean
  radioOf: string | null
}

export type PlayerPersist = {
  queue: string[]
  index: number
  shuffle: boolean
  repeat: RepeatMode
  speed: number
  position: number
  orderBeforeShuffle: string[] | null
  trackId: string | null
  videoOpen: boolean
  handoff?: YoutubeHandoff | null
}

type Hooks = {
  track: (id: string) => Track | undefined
  onCountedPlay: (id: string) => void
  onUnavailable: (id: string) => void
  onDuration: (id: string, sec: number) => void
  onPersist: (snap: PlayerPersist) => void
  onToast: (message: string) => void
}

type YTPlayer = {
  playVideo: () => void
  pauseVideo: () => void
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  mute: () => void
  unMute: () => void
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void
  getCurrentTime: () => number
  getDuration: () => number
  getVideoLoadedFraction: () => number
  setPlaybackRate: (rate: number) => void
  getIframe: () => HTMLIFrameElement
  destroy: () => void
}

type YTNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string
      height?: string
      host?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onError?: (event: { data: number }) => void
      }
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

const noopHooks: Hooks = {
  track: () => undefined,
  onCountedPlay: () => {},
  onUnavailable: () => {},
  onDuration: () => {},
  onPersist: () => {},
  onToast: () => {},
}

function silentWav(): string {
  const samples = 200
  const bytes = new Uint8Array(44 + samples)
  const view = new DataView(bytes.buffer)
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i)
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 8000, true)
  view.setUint32(28, 8000, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  write(36, 'data')
  view.setUint32(40, samples, true)
  bytes.fill(128, 44)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:audio/wav;base64,${btoa(binary)}`
}

class PlayerEngine {
  readonly audio: HTMLAudioElement
  private video!: HTMLVideoElement
  slotElement: HTMLDivElement | null = null
  snap: PlayerSnapshot
  private yt: YTPlayer | null = null
  private ytReady = false
  private playerPromise: Promise<void> | null = null
  private apiPromise: Promise<void> | null = null
  private hooks: Hooks = noopHooks
  private listeners = new Set<() => void>()
  private queue: string[] = []
  private index = 0
  private orderBeforeShuffle: string[] | null = null
  private shuffle = false
  private repeat: RepeatMode = 'off'
  private speed = 1
  private trackId: string | null = null
  private status: PlayStatus = 'idle'
  private position = 0
  private duration = 0
  private buffered = 0
  private mode: 'audio' | 'video' | 'embed' | null = null
  private videoOpen = false
  private wantsPlaying = false
  private suppress = false
  private counted = false
  private durationSent = false
  private skips = 0
  private gen = 0
  private streamBase = ''
  private quality: AudioQuality = 'max'
  private saveData = false
  private sleepUntil: number | null = null
  private sleepEndOfTrack = false
  private handoff: YoutubeHandoff | null = null
  private handoffPrompt = false
  private handoffSawHidden = false
  private sleepTimer = 0
  private tickTimer = 0
  private nudgeTimer = 0
  private persistTimer = 0
  private lastPersist = 0
  private wakeLock: WakeLockSentinel | null = null
  private unlocked = false
  private glitch = 0
  private embedTold = false
  private directMiss = false
  private radioOf: string | null = null
  private failedUrls = new Set<string>()
  private goodBases: string[] = []
  private cache = new Map<string, { url: string; at: number; tier: AudioQuality; expires: number }>()
  private slotWaiters: (() => void)[] = []

  constructor() {
    this.audio = document.createElement('audio')
    this.audio.preload = 'auto'
    this.audio.preservesPitch = true
    this.audio.setAttribute('playsinline', '')
    this.audio.className = 'vitrola-audio'
    document.body.appendChild(this.audio)
    this.video = document.createElement('video')
    this.video.className = 'vitrola-video'
    this.video.playsInline = true
    this.video.setAttribute('playsinline', '')
    this.video.preload = 'auto'
    document.body.appendChild(this.video)
    this.video.addEventListener('play', () => {
      if (this.mode !== 'video') return
      this.status = 'playing'
      this.directMiss = false
      this.startTicks()
      this.publish()
    })
    this.video.addEventListener('ended', () => {
      if (this.mode === 'video') this.handleEnded()
    })
    this.video.addEventListener('error', () => {
      if (this.mode !== 'video' || !this.trackId) return
      this.hooks.onToast('O vídeo da instância falhou. O áudio continua, sem abrir o YouTube.')
      this.videoOpen = false
      document.documentElement.dataset.video = '0'
      void this.tryAudioThenEmbed(this.trackId, this.position, this.gen)
    })
    this.audio.addEventListener('ended', () => {
      if (this.mode === 'audio') this.handleEnded()
    })
    this.audio.addEventListener('play', () => {
      if (this.mode !== 'audio') return
      this.status = 'playing'
      this.directMiss = false
      this.skips = 0
      this.glitch = 0
      this.startTicks()
      this.queueNext(this.gen)
      void this.applyWakeLock()
      this.publish()
    })
    this.audio.addEventListener('pause', () => {
      if (this.mode !== 'audio' || this.suppress || this.audio.ended) return
      if (this.wantsPlaying) {
        if (this.glitch < 3) {
          this.glitch += 1
          void this.audio.play().catch(() => undefined)
        }
        return
      }
      this.status = 'paused'
      this.stopTicks()
      this.publish()
    })
    this.audio.addEventListener('error', () => {
      if (this.mode !== 'audio' || !this.trackId || this.audio.src.startsWith('data:')) return
      this.cache.delete(this.trackId)
      if (this.wantsPlaying) void this.recover(this.trackId, this.audio.currentTime || this.position, this.gen)
    })
    this.snap = this.makeSnap()
    document.addEventListener('visibilitychange', () => this.onVisibility())
    window.addEventListener('pageshow', () => {
      if (this.handoff?.active) {
        this.handoffPrompt = true
        this.publish()
      }
    })
    this.bindSession()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setHooks(hooks: Hooks) {
    this.hooks = hooks
  }

  setStreamBase(base: string) {
    this.streamBase = base.trim()
  }

  setListenPrefs(quality: AudioQuality, saveData: boolean) {
    const changed = quality !== this.quality || saveData !== this.saveData
    this.quality = quality
    this.saveData = saveData
    document.documentElement.dataset.saveData = saveData ? '1' : '0'
    document.documentElement.dataset.quality = quality
    if (!changed) return
    this.cache.clear()
    if (saveData && this.videoOpen) {
      this.setVideoOpen(false)
      return
    }
    if (this.mode === 'audio' && this.trackId && this.wantsPlaying) this.startCurrent(this.position)
    else this.publish()
  }

  effectiveTier(): AudioQuality {
    return this.saveData ? 'eco' : this.quality
  }

  attach(slot: HTMLDivElement) {
    this.slotElement = slot
    for (const waiter of this.slotWaiters.splice(0)) waiter()
  }

  warmup() {
    void navigator.storage?.persist?.()
    void refreshInstances().then((list) => {
      this.goodBases = list
    })
  }

  prime(id: string | null) {
    void refreshInstances().then((list) => {
      this.goodBases = list
      if (!id || this.fresh(id)) return
      void resolveAudio(id, this.effectiveTier(), this.bases()).then((found) => {
        if (!found || this.trackId && this.trackId !== id && this.status === 'playing') return
        this.rememberBase(found.base)
        this.cache.set(id, { url: found.url, at: Date.now(), tier: this.effectiveTier(), expires: streamExpiry(found.url) })
      })
    })
  }

  useYouTubePlayer() {
    if (!this.trackId) return
    this.directMiss = false
    this.wantsPlaying = true
    void this.playEmbed(this.trackId, this.position, ++this.gen)
  }

  restore(saved: PlayerPersist | null) {
    if (!saved?.trackId) return
    this.queue = saved.queue.length ? saved.queue.slice() : [saved.trackId]
    this.index = Math.min(Math.max(saved.index, 0), Math.max(0, this.queue.length - 1))
    this.shuffle = saved.shuffle
    this.repeat = saved.repeat
    this.speed = saved.speed || 1
    this.audio.playbackRate = this.speed
    this.position = saved.position || 0
    this.orderBeforeShuffle = saved.orderBeforeShuffle
    this.trackId = saved.trackId
    this.videoOpen = Boolean(saved.videoOpen)
    this.handoff = saved.handoff?.active ? saved.handoff : null
    this.handoffPrompt = false
    this.duration = this.hooks.track(saved.trackId)?.durationSec ?? 0
    this.status = 'paused'
    this.wantsPlaying = false
    this.publish()
  }

  playIds(ids: string[], startIndex = 0) {
    this.radioOf = null
    const queue = ids.filter(Boolean)
    if (!queue.length) {
      this.queue = []
      this.index = 0
      this.trackId = null
      this.orderBeforeShuffle = null
      this.userPause()
      return
    }
    const index = Math.min(Math.max(0, startIndex), queue.length - 1)
    if (this.shuffle) {
      this.orderBeforeShuffle = queue.slice()
      this.queue = shuffledAround(queue, index)
      this.index = 0
    } else {
      this.orderBeforeShuffle = null
      this.queue = queue
      this.index = index
    }
    this.startCurrent(0)
  }

  cueIds(ids: string[], startIndex = 0) {
    this.radioOf = null
    const queue = ids.filter(Boolean)
    if (!queue.length) return
    this.userPause()
    this.queue = queue
    this.orderBeforeShuffle = null
    this.shuffle = false
    this.index = Math.min(Math.max(0, startIndex), queue.length - 1)
    this.trackId = this.queue[this.index] ?? null
    this.position = 0
    this.duration = this.trackId ? (this.hooks.track(this.trackId)?.durationSec ?? 0) : 0
    this.status = 'paused'
    this.publish()
    this.persistSoon()
  }

  openOnYouTube(): string | null {
    if (!this.queue.length && this.trackId) this.queue = [this.trackId]
    const chunk = watchChunk(this.queue, this.queue.length ? this.index : 0)
    if (!chunk.url) {
      this.hooks.onToast('Escolha uma faixa antes de abrir no YouTube.')
      return null
    }
    const popup = window.open(chunk.url, '_blank', 'noopener,noreferrer')
    if (!popup) {
      this.hooks.onToast('O Brave bloqueou a nova aba. Permita pop-ups deste site e toque de novo.')
      return null
    }
    this.hooks.onToast('Fila aberta no YouTube. Aqui a posição continua nesta faixa.')
    this.userPause()
    this.handoff = {
      active: true,
      index: this.index,
      openedAt: Date.now(),
      chunkStart: chunk.start,
      chunkEnd: chunk.end,
      total: chunk.total,
    }
    this.handoffPrompt = false
    this.handoffSawHidden = false
    this.publish()
    this.persistSoon()
    return chunk.url
  }

  dismissHandoff() {
    this.handoffPrompt = false
    this.publish()
  }

  showHandoffPrompt() {
    if (!this.handoff?.active) return
    this.handoffPrompt = true
    this.publish()
  }

  clearHandoff() {
    this.handoff = null
    this.handoffPrompt = false
    this.handoffSawHidden = false
    this.publish()
    this.persistSoon()
  }

  nudgeQueue(delta: number) {
    if (!this.queue.length) return
    const next = Math.min(this.queue.length - 1, Math.max(0, this.index + delta))
    this.index = next
    this.trackId = this.queue[next] ?? null
    this.position = 0
    this.duration = this.trackId ? (this.hooks.track(this.trackId)?.durationSec ?? 0) : 0
    if (this.handoff) this.handoff = { ...this.handoff, index: next }
    this.status = 'paused'
    this.publish()
    this.persistSoon()
  }

  replaceId(from: string, to: string) {
    if (!from || !to || from === to) return
    const wasPlaying = this.wantsPlaying && this.trackId === from
    const at = this.position
    const swap = (id: string) => (id === from ? to : id)
    this.queue = this.queue.map(swap)
    if (this.orderBeforeShuffle) this.orderBeforeShuffle = this.orderBeforeShuffle.map(swap)
    if (this.trackId === from) this.trackId = to
    this.cache.delete(from)
    this.publish()
    this.persistSoon()
    if (wasPlaying) this.startCurrent(at)
  }

  toggle() {
    if (!this.trackId) return
    if (this.wantsPlaying && (this.status === 'playing' || this.status === 'loading')) this.userPause()
    else this.resume()
  }

  resume() {
    if (!this.trackId) return
    this.wantsPlaying = true
    this.unlock()
    if ((this.mode === 'audio' || this.mode === 'video') && this.audio.src && !this.audio.src.startsWith('data:') && !this.videoOpen) {
      void this.audio.play().catch(() => {
        if (this.trackId) void this.tryAudioThenEmbed(this.trackId, this.position, this.gen)
      })
      return
    }
    if (this.videoOpen && this.trackId) {
      void this.playInstanceVideo(this.trackId, this.position, ++this.gen)
      return
    }
    void this.tryAudioThenEmbed(this.trackId, this.position, this.gen)
  }

  userPause() {
    this.wantsPlaying = false
    this.clearNudge()
    this.suppress = true
    this.audio.pause()
    this.video.pause()
    try {
      this.yt?.pauseVideo()
    } catch {
      /* player not ready */
    }
    this.suppress = false
    this.status = 'paused'
    this.stopTicks()
    void this.releaseWakeLock()
    this.publish()
    this.persistSoon()
  }

  next() {
    const next = indexAfterNext(this.index, this.queue.length, this.repeat)
    if (next === null) return
    this.index = next
    this.startCurrent(0)
  }

  prev() {
    const decision = indexAfterPrev(this.index, this.queue.length, this.repeat, this.position)
    if (decision.restart) {
      this.seek(0)
      if (this.wantsPlaying && this.status !== 'playing') this.resume()
      return
    }
    this.index = decision.index
    this.startCurrent(0)
  }

  seek(seconds: number) {
    const limit = this.duration > 0 ? this.duration : Math.max(seconds, 0)
    const next = Math.min(Math.max(0, seconds), limit)
    this.position = next
    if (this.mode === 'video') {
      try {
        this.video.currentTime = next
      } catch {
        /* metadata not in yet */
      }
    } else if (this.mode === 'audio' && this.audio.src && !this.audio.src.startsWith('data:')) {
      try {
        this.audio.currentTime = next
      } catch {
        /* metadata not in yet */
      }
    } else {
      try {
        this.yt?.seekTo(next, true)
      } catch {
        /* ignore */
      }
    }
    this.publish()
    this.persistSoon()
  }

  setShuffle(on: boolean) {
    if (on === this.shuffle) return
    const current = this.queue[this.index]
    if (on) {
      this.orderBeforeShuffle = this.queue.slice()
      this.queue = shuffledAround(this.queue, this.index)
    } else if (this.orderBeforeShuffle) {
      this.queue = this.orderBeforeShuffle
      this.orderBeforeShuffle = null
    }
    this.shuffle = on
    this.index = current ? Math.max(0, this.queue.indexOf(current)) : 0
    this.publish()
    this.persistSoon()
  }

  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off'
    this.publish()
    this.persistSoon()
  }

  setSpeed(speed: number) {
    if (!PLAYBACK_SPEEDS.includes(speed as (typeof PLAYBACK_SPEEDS)[number])) return
    this.speed = speed
    this.audio.playbackRate = speed
    try {
      this.yt?.setPlaybackRate(speed)
    } catch {
      /* ignore */
    }
    this.publish()
    this.persistSoon()
  }

  enqueue(id: string) {
    if (!this.trackId || !this.queue.length) {
      this.playIds([id], 0)
      return
    }
    if (this.queue.includes(id)) {
      this.hooks.onToast('Essa faixa já está na fila.')
      return
    }
    this.queue = [...this.queue, id]
    if (this.orderBeforeShuffle) this.orderBeforeShuffle = [...this.orderBeforeShuffle, id]
    this.hooks.onToast('Entrou no fim da fila.')
    this.publish()
    this.persistSoon()
  }

  playNext(id: string) {
    if (!this.trackId || !this.queue.length) {
      this.playIds([id], 0)
      return
    }
    const current = this.trackId
    this.queue = this.queue.filter((item) => item !== id)
    const currentIndex = Math.max(0, this.queue.indexOf(current))
    const at = Math.min(currentIndex + 1, this.queue.length)
    this.queue = [...this.queue.slice(0, at), id, ...this.queue.slice(at)]
    this.index = Math.max(0, this.queue.indexOf(current))
    this.hooks.onToast('Vai tocar em seguida.')
    this.publish()
    this.persistSoon()
  }

  clearUpcoming() {
    this.radioOf = null
    this.queue = this.queue.slice(0, this.index + 1)
    if (this.orderBeforeShuffle) this.orderBeforeShuffle = this.queue.slice()
    this.publish()
    this.persistSoon()
    this.hooks.onToast('O que vinha depois saiu da fila.')
  }

  removeAt(index: number) {
    if (index < 0 || index >= this.queue.length) return
    const removingCurrent = index === this.index
    const id = this.queue[index]
    this.queue = this.queue.filter((_, item) => item !== index)
    if (this.orderBeforeShuffle && id) {
      const drop = this.orderBeforeShuffle.indexOf(id)
      if (drop >= 0) this.orderBeforeShuffle = this.orderBeforeShuffle.filter((_, item) => item !== drop)
    }
    if (!this.queue.length) {
      this.trackId = null
      this.index = 0
      this.userPause()
      return
    }
    if (removingCurrent) {
      this.index = Math.min(index, this.queue.length - 1)
      if (this.wantsPlaying) this.startCurrent(0)
      else {
        this.trackId = this.queue[this.index] ?? null
        this.publish()
        this.persistSoon()
      }
      return
    }
    if (index < this.index) this.index -= 1
    this.publish()
    this.persistSoon()
  }

  move(from: number, to: number) {
    const current = this.queue[this.index]
    this.queue = moveItem(this.queue, from, to)
    this.index = current ? Math.max(0, this.queue.indexOf(current)) : 0
    this.publish()
    this.persistSoon()
  }

  setVideoOpen(open: boolean) {
    if (open && this.saveData) {
      this.hooks.onToast('Economia de dados está ligada. O vídeo fica escondido.')
      return
    }
    this.videoOpen = open
    document.documentElement.dataset.video = open ? '1' : '0'
    if (open && this.trackId) {
      const at = this.mode === 'video' ? this.video.currentTime || this.position : this.audio.currentTime || this.position
      void this.playInstanceVideo(this.trackId, at, ++this.gen)
    } else if (!open && this.trackId) {
      const at = this.video.currentTime || this.audio.currentTime || this.position
      this.suppress = true
      this.video.pause()
      this.suppress = false
      void this.tryAudioThenEmbed(this.trackId, at, ++this.gen)
    }
    this.publish()
    this.persistSoon()
  }

  setSleepMinutes(minutes: number | null) {
    window.clearTimeout(this.sleepTimer)
    this.sleepEndOfTrack = false
    if (!minutes) {
      this.sleepUntil = null
      this.publish()
      return
    }
    this.sleepUntil = Date.now() + minutes * 60_000
    this.sleepTimer = window.setTimeout(() => {
      this.sleepUntil = null
      this.userPause()
      this.hooks.onToast('O temporizador pausou a música.')
    }, minutes * 60_000)
    this.publish()
  }

  setSleepEndOfTrack(on: boolean) {
    window.clearTimeout(this.sleepTimer)
    this.sleepUntil = null
    this.sleepEndOfTrack = on
    this.publish()
  }

  private startCurrent(startSeconds: number) {
    const id = this.queue[this.index]
    if (!id) return
    const gen = ++this.gen
    this.trackId = id
    this.counted = false
    this.durationSent = false
    this.position = startSeconds
    this.duration = this.hooks.track(id)?.durationSec ?? 0
    this.buffered = 0
    this.wantsPlaying = true
    this.status = 'loading'
    this.glitch = 0
    this.unlock()
    this.startTicks()
    this.publish()
    this.persistSoon()
    this.directMiss = false
    if (this.videoOpen) {
      void this.playInstanceVideo(id, startSeconds, gen)
      return
    }
    void this.tryAudioThenEmbed(id, startSeconds, gen)
  }

  private bases(): string[] {
    return rankedInstances(this.streamBase || this.goodBases[0] || '')
  }

  private rememberBase(base: string) {
    this.goodBases = [base, ...this.goodBases.filter((item) => item !== base)].slice(0, 4)
  }

  private async tryAudioThenEmbed(id: string, start: number, gen: number) {
    const local = await localPlayUrl(id)
    if (gen !== this.gen) return
    if (local) {
      await this.playAudio(id, local, start, gen)
      return
    }
    const cached = this.fresh(id)
    if (cached) {
      await this.playAudio(id, cached, start, gen)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 8000)
    const found = await resolveAudio(id, this.effectiveTier(), this.bases(), controller.signal)
    window.clearTimeout(timer)
    if (gen !== this.gen) return
    if (found) {
      this.rememberBase(found.base)
      this.cache.set(id, { url: found.url, at: Date.now(), tier: this.effectiveTier(), expires: streamExpiry(found.url) })
      if (found.duration) this.hooks.onDuration(id, Math.round(found.duration))
      await this.playAudio(id, found.url, start, gen)
      return
    }
    this.missDirect()
  }

  private async recover(id: string, start: number, gen: number) {
    this.cache.delete(id)
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 8000)
    const found = await resolveAudio(id, this.effectiveTier(), this.bases(), controller.signal, this.failedUrls)
    window.clearTimeout(timer)
    if (gen !== this.gen || this.trackId !== id || !this.wantsPlaying) return
    if (found) {
      this.failedUrls.add(found.url)
      this.rememberBase(found.base)
      this.cache.set(id, { url: found.url, at: Date.now(), tier: this.effectiveTier(), expires: streamExpiry(found.url) })
      await this.playAudio(id, found.url, start, gen)
      return
    }
    this.missDirect()
  }

  private missDirect() {
    this.wantsPlaying = false
    this.status = 'paused'
    this.directMiss = true
    this.mode = 'audio'
    this.stopTicks()
    this.publish()
  }

  dismissDirect() {
    this.directMiss = false
    this.publish()
  }

  private async playInstanceVideo(id: string, start: number, gen: number) {
    const found = await resolvePicture(id, this.effectiveTier(), this.bases())
    if (gen !== this.gen) return
    if (!found) {
      this.videoOpen = false
      document.documentElement.dataset.video = '0'
      this.hooks.onToast('Não achei um vídeo sem anúncio. O áudio segue pela instância.')
      this.publish()
      void this.tryAudioThenEmbed(id, start, gen)
      return
    }
    this.mode = 'video'
    this.suppress = true
    this.audio.pause()
    this.suppress = false
    try {
      this.video.src = found.url
      await waitForMetadata(this.video)
      if (gen !== this.gen) return
      if (start > 0 && Number.isFinite(this.video.duration)) this.video.currentTime = Math.min(start, Math.max(0, this.video.duration - 0.25))
      await this.video.play()
      this.directMiss = false
    } catch {
      if (gen !== this.gen) return
      this.videoOpen = false
      document.documentElement.dataset.video = '0'
      this.hooks.onToast('O vídeo da instância não tocou. Voltando ao áudio, sem o YouTube.')
      void this.tryAudioThenEmbed(id, start, gen)
    }
  }

  playAt(index: number) {
    if (index < 0 || index >= this.queue.length) return
    if (index === this.index && this.trackId === this.queue[index] && this.status !== 'idle') return
    this.index = index
    this.startCurrent(0)
  }

  /** Replace the queue with an artist station and keep the badge until the next manual play. */
  startRadio(ids: string[], artist: string) {
    this.radioOf = artist.trim() || null
    this.replaceQueue(ids)
  }

  /** Swap the upcoming queue without touching the audible element. */
  replaceQueue(ids: string[]) {
    const queue = ids.filter(Boolean)
    if (!queue.length) return
    const keep = this.trackId && queue.includes(this.trackId) ? this.trackId : null
    this.queue = queue
    this.orderBeforeShuffle = null
    this.index = keep ? queue.indexOf(keep) : 0
    if (!keep) {
      this.startCurrent(0)
      return
    }
    this.publish()
    this.persistSoon()
    this.queueNext(this.gen)
  }

  private async playAudio(id: string, url: string, start: number, gen: number) {
    this.mode = 'audio'
    this.tryPauseEmbed()
    try {
      this.suppress = true
      this.audio.pause()
      this.audio.src = url
      this.audio.playbackRate = this.speed
      await waitUntilPlayable(this.audio, 3500)
      if (gen !== this.gen) return
      if (start > 0 && Number.isFinite(this.audio.duration)) {
        this.audio.currentTime = Math.min(start, Math.max(0, this.audio.duration - 0.25))
      }
      this.suppress = false
      await this.audio.play()
    } catch {
      this.suppress = false
      if (gen !== this.gen) return
      this.failedUrls.add(url)
      this.cache.delete(id)
      await this.recover(id, start, gen)
    }
  }

  private async playEmbed(id: string, start: number, gen: number) {
    this.mode = 'embed'
    this.suppress = true
    this.audio.pause()
    this.suppress = false
    try {
      await this.ensurePlayer()
    } catch {
      if (gen !== this.gen) return
      this.wantsPlaying = false
      this.status = 'paused'
        this.hooks.onToast('O player do YouTube não carregou. As faixas de áudio direto também não responderam.')
      this.publish()
      return
    }
    if (gen !== this.gen || this.trackId !== id || !this.wantsPlaying) return
    try {
      this.yt?.unMute()
      // setPlaybackQuality, suggestedQuality and the vq parameter are ignored
      // by the current IFrame player. YouTube picks the rendition. The only
      // signal we still control is the iframe size, set from the quality preference.
      this.yt?.loadVideoById({ videoId: id, startSeconds: Math.max(0, start) })
      this.yt?.setPlaybackRate(this.speed)
      if (!this.embedTold) {
        this.embedTold = true
        this.hooks.onToast('Áudio direto indisponível. O player do YouTube pode começar com anúncio e pausar com a tela apagada.')
      }
      this.status = 'loading'
      this.publish()
    } catch {
      this.wantsPlaying = false
      this.status = 'paused'
      this.hooks.onToast('Não consegui começar esta faixa.')
      this.publish()
    }
  }

  private async ensurePlayer(): Promise<void> {
    if (this.yt && this.ytReady) return
    if (this.playerPromise) return this.playerPromise
    this.playerPromise = this.buildPlayer().catch((error: unknown) => {
      this.playerPromise = null
      throw error
    })
    return this.playerPromise
  }

  private async buildPlayer(): Promise<void> {
    await this.loadApi()
    await this.waitSlot()
    await this.createPlayer()
  }

  private loadApi(): Promise<void> {
    if (window.YT?.Player) return Promise.resolve()
    if (this.apiPromise) return this.apiPromise
    this.apiPromise = new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.apiPromise = null
        reject(new Error('timeout'))
      }, 12000)
      window.onYouTubeIframeAPIReady = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      if (document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) return
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      script.onerror = () => {
        window.clearTimeout(timeout)
        this.apiPromise = null
        reject(new Error('blocked'))
      }
      document.head.appendChild(script)
    })
    return this.apiPromise
  }

  private waitSlot(): Promise<void> {
    if (this.slotElement) return Promise.resolve()
    return new Promise((resolve) => this.slotWaiters.push(resolve))
  }

  private createPlayer(): Promise<void> {
    const YT = window.YT
    const slot = this.slotElement
    if (!YT || !slot) return Promise.reject(new Error('player'))
    return new Promise((resolve, reject) => {
      const mount = document.createElement('div')
      slot.replaceChildren(mount)
      const timeout = window.setTimeout(() => reject(new Error('player-timeout')), 15000)
      this.yt = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        host: 'https://www.youtube.com',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          origin: location.origin,
          enablejsapi: 1,
          hl: 'pt',
        },
        events: {
          onReady: () => {
            window.clearTimeout(timeout)
            this.ytReady = true
            try {
              this.yt?.setPlaybackRate(this.speed)
            } catch {
              /* ignore */
            }
            const iframe = this.safeIframe()
            iframe?.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen')
            iframe?.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
            iframe?.setAttribute('title', 'Player de vídeo do YouTube')
            resolve()
          },
          onStateChange: (event) => this.onYtState(event.data),
          onError: (event) => this.onYtError(event.data),
        },
      })
    })
  }

  private onYtState(state: number) {
    if (this.mode !== 'embed') return
    if (state === 1) {
      this.status = 'playing'
      this.wantsPlaying = true
      this.skips = 0
      this.glitch = 0
      this.startTicks()
      this.queueNext(this.gen)
      void this.applyWakeLock()
    } else if (state === 2) {
      if (this.suppress) return
      if (this.wantsPlaying) return
      this.status = 'paused'
      this.stopTicks()
    } else if (state === 0) {
      this.handleEnded()
      return
    } else if (state === 3 && this.status !== 'playing') this.status = 'loading'
    this.publish()
  }

  private onYtError(code: number) {
    if (this.mode !== 'embed' || !this.trackId) return
    const missing = code === 100 || code === 101 || code === 150
    if (missing) this.hooks.onUnavailable(this.trackId)
    this.hooks.onToast(
      code === 100
        ? 'Esta faixa não está mais disponível.'
        : code === 101 || code === 150
          ? 'O dono do vídeo não deixa tocar fora do YouTube.'
          : 'O YouTube não conseguiu tocar esta faixa.',
    )
    this.skipBroken()
  }

  private skipBroken() {
    this.skips += 1
    if (this.skips >= Math.max(1, this.queue.length)) {
      this.skips = 0
      this.userPause()
      return
    }
    this.index = (this.index + 1) % this.queue.length
    this.startCurrent(0)
  }

  private handleEnded() {
    if (this.sleepEndOfTrack) {
      this.sleepEndOfTrack = false
      this.userPause()
      this.hooks.onToast('O temporizador pausou no fim da faixa.')
      return
    }
    const next = indexAfterEnd(this.index, this.queue.length, this.repeat)
    if (next === null) {
      this.wantsPlaying = false
      this.status = 'paused'
      this.position = this.duration || this.position
      this.stopTicks()
      this.publish()
      this.persistSoon()
      return
    }
    this.index = next
    this.startCurrent(0)
  }

  private sample() {
    if (this.mode === 'video') {
      this.position = this.video.currentTime || 0
      if (Number.isFinite(this.video.duration) && this.video.duration > 0) this.duration = this.video.duration
    } else if (this.mode === 'audio') {
      this.position = this.audio.currentTime || 0
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) this.duration = this.audio.duration
      try {
        this.buffered = this.audio.buffered.length ? this.audio.buffered.end(this.audio.buffered.length - 1) : 0
      } catch {
        this.buffered = 0
      }
    } else if (this.yt && this.mode === 'embed') {
      try {
        this.position = this.yt.getCurrentTime() || 0
        const duration = this.yt.getDuration()
        if (duration) this.duration = duration
        this.buffered = this.duration * (this.yt.getVideoLoadedFraction() || 0)
      } catch {
        /* player moved */
      }
    }
    if (!this.durationSent && this.duration > 1 && this.trackId) {
      this.durationSent = true
      this.hooks.onDuration(this.trackId, Math.round(this.duration))
    }
    if (!this.counted && this.trackId) {
      const halfway = this.duration > 0 && this.position >= this.duration * 0.5 && this.position > 8
      if (this.position >= 30 || halfway) {
        this.counted = true
        this.hooks.onCountedPlay(this.trackId)
      }
    }
    if (this.wantsPlaying && Date.now() - this.lastPersist > 5000) {
      this.lastPersist = Date.now()
      this.persistSoon()
    }
    this.publish()
  }

  private onVisibility() {
    const visible = document.visibilityState === 'visible'
    if (!visible) {
      if (this.handoff?.active) this.handoffSawHidden = true
      void this.releaseWakeLock()
      return
    }
    if (shouldPromptHandoff(Boolean(this.handoff?.active), this.handoffSawHidden, true)) {
      this.handoffPrompt = true
      this.handoffSawHidden = false
      this.publish()
    }
    this.clearNudge()
    if (this.wantsPlaying && this.audio.paused && this.mode === 'audio') {
      void this.audio.play().catch(() => undefined)
    } else if (this.wantsPlaying && this.mode === 'embed' && this.status !== 'playing') {
      try {
        this.yt?.playVideo()
      } catch {
        /* ignore */
      }
    }
    void this.applyWakeLock()
  }

  private clearNudge() {
    window.clearInterval(this.nudgeTimer)
    this.nudgeTimer = 0
  }

  private queueNext(gen: number) {
    let cursor = this.index
    for (let step = 0; step < 2; step++) {
      const next = indexAfterEnd(cursor, this.queue.length, this.repeat === 'one' ? 'off' : this.repeat)
      if (next === null) return
      cursor = next
      const id = this.queue[next]
      if (!id || this.fresh(id)) continue
      void resolveAudio(id, this.effectiveTier(), this.bases()).then((found) => {
        if (!found || gen !== this.gen) return
        this.rememberBase(found.base)
        this.cache.set(id, { url: found.url, at: Date.now(), tier: this.effectiveTier(), expires: streamExpiry(found.url) })
      })
    }
  }

  private startTicks() {
    if (this.tickTimer) return
    this.tickTimer = window.setInterval(() => this.sample(), 250)
  }

  private stopTicks() {
    window.clearInterval(this.tickTimer)
    this.tickTimer = 0
  }

  private unlock() {
    if (this.unlocked) return
    try {
      const previous = this.audio.src
      this.audio.src = silentWav()
      const pending = this.audio.play()
      this.unlocked = true
      void pending?.catch(() => {
        if (this.audio.src.startsWith('data:')) this.unlocked = false
      })
      if (previous && !previous.startsWith('data:')) this.audio.src = previous
    } catch {
      /* autoplay still locked */
    }
  }

  private tryPauseEmbed() {
    this.suppress = true
    try {
      this.yt?.mute()
      this.yt?.pauseVideo()
    } catch {
      /* ignore */
    }
    this.suppress = false
  }

  private fresh(id: string): string | null {
    const hit = this.cache.get(id)
    if (!hit || hit.tier !== this.effectiveTier()) return null
    if (Date.now() > hit.expires) {
      this.cache.delete(id)
      return null
    }
    return hit.url
  }

  private safeIframe(): HTMLIFrameElement | null {
    try {
      return this.yt?.getIframe() ?? null
    } catch {
      return null
    }
  }

  private async applyWakeLock() {
    if (!this.wantsPlaying || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
    try {
      this.wakeLock ??= await navigator.wakeLock.request('screen')
    } catch {
      /* the system can refuse */
    }
  }

  private async releaseWakeLock() {
    try {
      await this.wakeLock?.release()
    } catch {
      /* ignore */
    }
    this.wakeLock = null
  }

  private bindSession() {
    if (!('mediaSession' in navigator)) return
    const bind = (action: MediaSessionAction, run: () => void) => {
      try {
        navigator.mediaSession.setActionHandler(action, run)
      } catch {
        /* this browser skips the action */
      }
    }
    bind('play', () => this.resume())
    bind('pause', () => this.userPause())
    bind('previoustrack', () => this.prev())
    bind('nexttrack', () => this.next())
    bind('seekbackward', () => this.seek(this.position - 10))
    bind('seekforward', () => this.seek(this.position + 10))
    bind('stop', () => this.userPause())
    try {
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') this.seek(details.seekTime)
      })
    } catch {
      /* ignore */
    }
  }

  private syncSession() {
    if (!('mediaSession' in navigator) || !this.trackId) return
    const track = this.hooks.track(this.trackId)
    if (!track) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: [
          { src: thumbnail(track.id, 'mq'), sizes: '320x180', type: 'image/jpeg' },
          { src: thumbnail(track.id, 'hq'), sizes: '480x360', type: 'image/jpeg' },
        ],
      })
      navigator.mediaSession.playbackState = this.status === 'playing' ? 'playing' : 'paused'
      if (this.duration > 0 && this.position >= 0 && this.position <= this.duration) {
        navigator.mediaSession.setPositionState({
          duration: this.duration,
          playbackRate: this.speed || 1,
          position: Math.min(this.position, this.duration),
        })
      }
    } catch {
      /* metadata can reject a bad artwork url */
    }
    document.title = this.status === 'playing' ? `${track.title} · Vitrola` : 'Vitrola'
  }

  private persistSoon() {
    window.clearTimeout(this.persistTimer)
    this.persistTimer = window.setTimeout(() => {
      this.hooks.onPersist({
        queue: this.queue.slice(),
        index: this.index,
        shuffle: this.shuffle,
        repeat: this.repeat,
        speed: this.speed,
        position: this.position,
        orderBeforeShuffle: this.orderBeforeShuffle?.slice() ?? null,
        trackId: this.trackId,
        videoOpen: this.videoOpen,
        handoff: this.handoff,
      })
    }, 350)
  }

  private publish() {
    this.snap = this.makeSnap()
    for (const listener of this.listeners) listener()
    this.syncSession()
  }

  private makeSnap(): PlayerSnapshot {
    return {
      queue: this.queue,
      index: this.index,
      trackId: this.trackId,
      shuffle: this.shuffle,
      repeat: this.repeat,
      speed: this.speed,
      status: this.status,
      position: this.position,
      duration: this.duration,
      buffered: this.buffered,
      mode: this.mode,
      videoOpen: this.videoOpen,
      directMiss: this.directMiss,
      sleepUntil: this.sleepUntil,
      sleepEndOfTrack: this.sleepEndOfTrack,
      handoff: this.handoff,
      handoffPrompt: this.handoffPrompt,
      radioOf: this.radioOf,
    }
  }
}

function waitUntilPlayable(media: HTMLMediaElement, limit: number): Promise<void> {
  if (media.readyState >= 2) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('slow')), limit)
    const ok = () => finish()
    const bad = () => finish(new Error('media'))
    function finish(error?: Error) {
      window.clearTimeout(timer)
      media.removeEventListener('canplay', ok)
      media.removeEventListener('error', bad)
      if (error) reject(error)
      else resolve()
    }
    media.addEventListener('canplay', ok)
    media.addEventListener('error', bad)
  })
}

function waitForMetadata(audio: HTMLMediaElement): Promise<void> {
  if (audio.readyState >= 1) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      audio.removeEventListener('loadedmetadata', done)
      audio.removeEventListener('error', done)
      resolve()
    }
    audio.addEventListener('loadedmetadata', done)
    audio.addEventListener('error', done)
  })
}

export const engine = new PlayerEngine()
