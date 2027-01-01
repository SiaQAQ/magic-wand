import GUI from 'lil-gui'
import { tuning } from '../config'
import type { Profiles } from '../core/calibration'
import type { Result } from '../core/engine'
import type { WandSound } from '../platform/sound'
import type { SessionStats } from '../platform/stats'
import { Playback, Recorder, parseTrace } from './trace'
import { artState } from '../render/art'

interface Context {
  profiles: Profiles
  reset(): void
  status(): { stats: SessionStats, audio: ReturnType<WandSound['status']>, output?: Result, samples: number, muted: boolean, xr: boolean }
}

function download(payload: unknown, name: string) {
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'atelier-' + name + '-' + Date.now() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export class DebugPanel {
  private gui?: GUI
  private recording = new Recorder()
  private playback?: Playback
  private oneStep = false
  private sessionInfo?: Record<string, unknown>
  private report?: Record<string, unknown>
  private lastRefresh = 0
  private opts = {
    speed: 1, recordXR: false, backdrop: 'room',
    act: '—', music: '—', signal: '—', gesture: '—', source: '—', fps: '—', log: '—', calibration: '—',
    record: () => this.toggleRecord(), replay: () => this.replay(),
    example: () => this.example('desktop-trace'),
    performance: () => this.example('act-one-trace'),
    pause: () => { if (this.playback) this.playback.paused = !this.playback.paused },
    step: () => {
      if (!this.playback || this.playback.done) this.replay()
      if (this.playback) this.playback.paused = this.oneStep = true
    },
    stop: () => this.stop(), save: () => {
      if (this.recording.trace?.frames.length) download(this.recording.trace, 'trace')
      else this.opts.log = '请先录一段'
    },
    load: () => this.load(),
    report: () => download(this.report ?? { ...this.ctx.status().stats.summary(), audio: this.ctx.status().audio }, 'report'),
  }

  private async example(name: 'desktop-trace' | 'act-one-trace') {
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'sim/' + name + '.json')
      const demo = parseTrace(await response.text())
      if (this.ctx.status().xr) return
      this.stop()
      this.ctx.reset()
      this.playback = new Playback(demo)
      this.gui?.hide()
    } catch { this.opts.log = '无法载入示例' }
  }

  constructor(private ctx: Context) {
    window.addEventListener('keydown', e => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || this.ctx.status().xr) return
      if (e.code === 'F2') {
        e.preventDefault()
        if (!this.gui) this.create()
        else this.gui.show(this.gui._hidden)
      }
      if (e.code === 'F6') { e.preventDefault(); this.toggleRecord() }
      if (e.code === 'F7') { e.preventDefault(); this.replay() }
      if (e.code === 'F8') { e.preventDefault(); this.stop() }
    })
    if (new URLSearchParams(location.search).has('debug')) this.create()
    // Dev-only inspection hook for reproducible browser checks and ADB devtools.
    const inspector = {
      status: () => ({ ...ctx.status(), trace: this.recording.trace, playing: this.playing,
        recording: this.recording.recording, report: this.report, offsets: ctx.profiles.snapshot(), art: artState() }),
      config: tuning,
    }
    Object.assign(window, { atelierM1: inspector, atelierM2: inspector })
  }

  get speed() { return this.opts.speed }
  get playing() { return !!this.playback }
  get idlePlayback() { return this.playback?.done || this.playback?.paused }

  private create() {
    const gui = this.gui = new GUI({ title: 'M2 · 魔屋苏醒   F2' })
    const v = this.opts
    for (const [k, title] of [
      ['fps', '帧率 / 调用 / 面'], ['source', '右手 / 左手'], ['signal', '米每秒 / 弧度每秒'],
      ['act', '96 BPM · 小节'], ['music', '采样 / 合拍 / 漏拍'],
      ['gesture', '最近动作'], ['calibration', '杖长 / 校准'], ['log', '轨迹'],
    ] as const) gui.add(v, k).disable().name(title)
    const trace = gui.addFolder('轨迹录放')
    trace.add(v, 'record').name('F6   开始 / 结束录制')
    trace.add(v, 'replay').name('F7   从头回放')
    trace.add(v, 'pause').name('暂停 / 继续')
    trace.add(v, 'step').name('单帧前进')
    trace.add(v, 'speed', [0.25, 0.5, 1, 1.5, 2]).name('回放速度')
    trace.add(v, 'stop').name('F8   回到实时')
    trace.add(v, 'performance').name('播放 45 秒第一幕')
    trace.add(v, 'example').name('播放 12 秒示例')
    trace.add(v, 'save').name('导出轨迹 JSON')
    trace.add(v, 'load').name('载入轨迹 JSON')
    trace.add(v, 'recordXR').name('录制下次 MR 输入')
    trace.add(v, 'report').name('导出最近会话统计')
    const g = tuning.gestures
    const right = gui.addFolder('手势 · 右手').close()
    right.add(g, 'cone', 0.1, 0.65, 0.01).name('吸附半角 / rad')
    right.add(g, 'assist', 1, 1.45, 0.01).name('引导宽容度')
    right.add(g, 'flickSpeed', 0.15, 1.5, 0.01).name('顿拍速度')
    right.add(g, 'flickAngular', 0.7, 6, 0.05).name('顿拍角速度')
    right.add(g, 'stopRatio', 0.1, 0.65, 0.01).name('急停速度比')
    right.add(g, 'liftSpeed', 0.15, 1.9, 0.01).name('上挑速度')
    right.add(g, 'liftTravel', 0.04, 0.25, 0.002).name('上挑位移')
    right.add(g, 'swirlRadius', 0.015, 0.1, 0.001).name('搅拌半径')
    right.add(g, 'swirlAngle', 3.5, 6.15, 0.01).name('搅拌弧度')
    right.add(g, 'swirlSeconds', 0.4, 3, 0.05).name('搅拌累计秒数')
    right.add(g, 'slashSpeed', 0.4, 3, 0.01).name('横扫速度')
    right.add(g, 'slashTravel', 0.05, 0.32, 0.002).name('横扫位移')
    right.add(g, 'cooldown', 0.06, 0.55, 0.01).name('冷却 / s')
    const motion = gui.addFolder('左手与追踪').close()
    motion.add(g, 'leftSpeed', 0.04, 0.6, 0.005).name('升降速度')
    motion.add(g, 'leftTravel', 0.01, 0.12, 0.001).name('升降位移')
    motion.add(g, 'holdDuration', 0.5, 3, 0.1).name('定身 / s')
    motion.add(tuning.input, 'minCutoff', 0.4, 8, 0.1).name('One Euro 截止')
    motion.add(tuning.input, 'beta', 1, 40, 0.1).name('位置 β')
    motion.add(tuning.input, 'angularBeta', 0.2, 12, 0.1).name('朝向 β')
    motion.add(tuning.input, 'occlusion', 0.12, 0.15, 0.005).name('遮挡外推 / s')
    const brush = gui.addFolder('笔触与测试音').close()
    brush.add(tuning.art, 'enabled').name('油画资产包 v2')
    brush.add(tuning.art, 'normalScale', 0, 1.8, 0.01).name('厚涂法线强度')
    brush.add(tuning.paint, 'startSpeed', 0.025, 0.2, 0.001).name('起笔速度 / m/s')
    brush.add(tuning.paint, 'motionTime', 0.02, 0.12, 0.005).name('手部抗抖 / s')
    brush.add(tuning.paint, 'lifetime', 0.16, 1.15, 0.01).name('笔触留存 / s')
    brush.add(tuning.paint, 'maxWidth', 0.022, 0.1, 0.001).name('最大宽度 / m')
    brush.add(tuning.paint, 'speedGain', 0.2, 2.5, 0.01).name('笔速权重')
    brush.add(tuning.audio, 'metronome').name('三拍测试音')
    brush.add(tuning.audio, 'music', 0, 1.35, 0.01).name('管弦乐音量')
    brush.add(tuning.audio, 'volume', 0, 1, 0.01).name('音量')
    brush.add(v, 'backdrop', { 客厅: 'room', 白墙: 'white', 暗室: 'dark' }).name('模拟环境')
      .onChange((value: string) => {
        const node = document.querySelector<HTMLElement>('#stage')!
        if (value === 'room') delete node.dataset.backdrop
        else node.dataset.backdrop = value
      })
    gui.add({ restore: () => gui.reset() }, 'restore').name('恢复初始参数')
  }

  private stop() {
    this.recording.stop()
    if (this.playback) this.ctx.reset()
    this.playback = undefined
    this.oneStep = false
    this.opts.log = (this.recording.trace?.frames.length ?? 0) + ' 帧 · 实时'
  }

  private toggleRecord() {
    if (this.recording.recording) { this.stop(); return }
    this.stop()
    this.ctx.reset()
    this.recording.start(this.ctx.profiles)
  }

  private replay() {
    this.stop()
    const trace = this.recording.trace
    if (!trace?.frames.length) { this.opts.log = '请先录一段'; return }
    this.ctx.reset()
    this.playback = new Playback(trace)
  }

  private load() {
    const file = document.createElement('input')
    file.type = 'file'
    file.accept = '.json'
    file.onchange = async () => {
      const entry = file.files?.[0]
      if (!entry) return
      try {
        if (entry.size > 18 * 1024 * 1024) throw Error()
        const trace = parseTrace(await entry.text())
        this.stop()
        this.recording.trace = trace
        this.opts.log = '已载入 ' + trace.frames.length + ' 帧'
      } catch { this.opts.log = '无效轨迹' }
    }
    file.click()
  }

  startSession(session: XRSession, profiles: Profiles) {
    this.gui?.hide()
    this.stop()
    this.sessionInfo = {
      enabledFeatures: session.enabledFeatures, blend: session.environmentBlendMode,
      initialFrameRate: session.frameRate, requestedHz: tuning.quality.targetHz,
    }
    if (this.opts.recordXR || new URLSearchParams(location.search).has('record')) this.recording.start(profiles)
  }

  endSession(stats: SessionStats, hapticRequests: number) {
    this.recording.stop()
    this.report = { ...this.sessionInfo, hapticRequests, ...stats.summary(), audio: this.ctx.status().audio }
    console.info('Atelier M2 · XR', this.report)
    if (new URLSearchParams(location.search).has('debug')) this.gui?.show()
  }

  record(out: Result) { this.recording.push(out) }

  advance(dt: number, consume: (out: Result) => void) {
    if (!this.playback) return
    this.playback.speed = this.opts.speed
    this.playback.advance(dt, consume, this.oneStep)
    this.oneStep = false
  }

  refresh(t: number) {
    if (!this.gui || this.gui._hidden || t - this.lastRefresh < 0.1) return
    this.lastRefresh = t
    const { output, stats, audio } = this.ctx.status()
    const wand = output?.wand
    const v = this.opts
    const a = output?.act
    if (a) {
      const phase = { waiting: '画圈', lift: '上挑', waltz: '共舞', bow: '谢幕' }[a.phase]
      v.act = phase + ' · ' + a.bar + '/24 · ' + a.elapsed.toFixed(1) + 's'
      v.music = audio.loaded.length + '/7 · ' + a.hits + ' / ' + a.missed
    }
    v.source = stats.mode
    v.gesture = stats.last + ' × ' + (stats.counts[stats.last as keyof typeof stats.counts] ?? 0)
    v.signal = wand ? wand.speed.toFixed(2) + ' / ' + wand.hand.angular.toFixed(2) : '—'
    v.fps = stats.fps.toFixed(0) + ' / ' + stats.calls + ' / ' + stats.triangles
    v.calibration = (wand ? (wand.tip.distanceTo(wand.hand.p) * 100).toFixed(1) : '—') + ' cm · ' +
      (output?.calibration.active ? (output.calibration.progress * 100).toFixed(0) + '%' : this.ctx.profiles.persistent ? '本地' : '内存')
    if (this.playback) v.log = this.playback.done ? '回放结束 · F8 返回' : '回放 ' + this.playback.position
    if (this.recording.recording) v.log = '录制 ' + this.recording.trace?.frames.length
    for (const controller of this.gui.controllers) controller.updateDisplay()
  }
}
