/**
 * Finds how good a picture this machine can draw evenly. It is told about every frame and says when to change.
 * Knows nothing of the screen, so it runs in Node: `test/level.mjs` tries it on made-up machines.
 */

/** tall: at most this many lines of picture, or as a share of the screen's own if 1 or less. sun: 2 shadows drawn every frame, 1 the yard's drawn once and kept, 0 none. grass: how much of it stays. cost: graphics time next to the best step, as measured. */
export type Step = { name: string; tall: number; sun: 0 | 1 | 2; map: number; grass: number; cost: number }
/** a computer starts at the top, with nothing left out */
export const HOME: Step[] = [
  { name: 'least', tall: .5, sun: 0, map: 2048, grass: .35, cost: .2 },
  { name: 'low', tall: .6, sun: 1, map: 2048, grass: .35, cost: .26 },
  { name: 'middle', tall: .8, sun: 1, map: 2048, grass: .35, cost: .36 },
  { name: 'light', tall: 1, sun: 1, map: 2048, grass: .35, cost: .48 },
  { name: 'full', tall: 1, sun: 2, map: 3072, grass: 1, cost: 1 },
]
/** a TV device starts in the middle, at 30 frames a second */
export const TV: Step[] = [
  { name: '432p bare', tall: 432, sun: 0, map: 1024, grass: 0, cost: .125 },
  { name: '540p bare', tall: 540, sun: 0, map: 1024, grass: 0, cost: .155 },
  { name: '540p flat', tall: 540, sun: 0, map: 1024, grass: 1, cost: .205 },
  { name: '540p', tall: 540, sun: 1, map: 1024, grass: 1, cost: .24 },
  { name: '720p', tall: 720, sun: 1, map: 1024, grass: 1, cost: .33 },
  { name: '900p', tall: 900, sun: 1, map: 1024, grass: 1, cost: .46 },
  { name: '1080p', tall: 1080, sun: 1, map: 1024, grass: 1, cost: .62 },
] // its lawn has only a third of the blades to begin with
export type Limit = '' | 'processor' | 'graphics'
/** gap: ms since the frame before. busy: how long the page worked on it. gpu: how long the graphics did, if that can be known. rough: that was found by waiting for them, so it's never more than this but may be far less. copy: how much of busy went into fetching the picture and putting it up by hand, where that's needed (see show.ts); it goes with the size of the picture. */
export type Frame = { gap: number; busy: number; gpu: number | null; rough?: boolean; copy?: number }
type Look = { gap: number; late: number; busy: number; gpu: number | null; rough: boolean; copy: number; n: number }
type Want = { at: number; half: boolean; why: string; cap?: boolean; guess?: { from: number; gap: number }; beats?: number }

const WINDOW = 1000, SETTLE = 450, ROOM = .58, ROOMY = 'room to spare'
/** ms: a game that just began still builds and loads things */ const BEGIN = 2500, /** so does the page for this long, and that says nothing about how it will play */ YOUNG = 25000, /** seconds a sharper picture is on trial */ TRIAL = 8
const mid = (a: number[], k = .5) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * k))] }

export class Level {
  at: number; /** every other frame is left out, for an even 30 */ half: boolean
  limit: Limit = ''; /** the last full second */ seen: Look | null = null; /** what it would like to change to as soon as nobody's looking */ want: Want | null = null
  /** why it is where it is */ why = 'start'
  /** Where pictures are copied: how many beats of the screen later each is fetched. At once is seen soonest, but the page waits for the graphics; later costs less of its time. */ beats = 1
  /** the size of picture at which fetching it at once was too much */ private soon = Infinity; /** at once is less work too */ private cheap = false; /** what the page took before it was tried at another time */ private was = 0; private pace = 0; /** later still was no help */ private never = false; private screen: number
  steps: Step[]; tv: boolean; private f: Frame[] = []; private span = 0; private wait = SETTLE; private good = 0; private bad = 0; private top: number; private fast = true; private age = 0; /** ms until what it once couldn't do gets another chance, how often it couldn't, and whether that's final */ private rest = 0; private fails = 0; private over = false; private trial = 0; /** how much of the page's height the picture takes: less while a card is under it */ part = 1; private long = 0; /** what the driver says of the graphics' time isn't to be trusted */ private doubt = false; private yes: boolean[] = []
  /** a step down taken on a guess, to be undone if it didn't help */ private guess: { from: number; gap: number } | null = null; /** lowering the picture is known not to help */ private useless = false
  /** screen: lines of picture the screen can show at all. Steps that come to the same are left out. */
  constructor(tv: boolean, screen = 1080, steps = tv ? TV.filter((s, i) => !i || TV[i - 1].tall < screen || s.sun !== TV[i - 1].sun) : HOME) { this.tv = tv; this.screen = screen; this.steps = steps; this.top = steps.length - 1; this.at = tv ? steps.filter(s => s.tall <= 720).length - 1 : this.top; this.half = tv }
  get step() { return this.steps[this.at] }
  /** how many pixels step n draws, next to the one it's on */
  private share(n: number) { const l = (i: number) => { const k = this.steps[i].tall; return Math.min(k > 1 ? k : k * this.screen, this.screen) }; return (l(n) / l(this.at)) ** 2 }
  /** a different game or view asks for something else: what was seen so far says nothing about it, and the picture may help after all */
  fresh() { this.f = []; this.span = 0; this.wait = this.tv ? BEGIN : SETTLE; this.rest = Math.min(this.rest, 12000); this.fails = Math.min(this.fails, 2); this.good = this.bad = 0; this.guess = null; this.useless = false; this.want = null }

  /** sync: ms between two pictures of the screen. calm: a change wouldn't be noticed now. True when something changed. */
  feed(f: Frame, sync: number, calm: boolean): boolean {
    this.age += Math.min(f.gap, 250); this.rest -= f.gap; if (this.wait > 0) { this.wait -= Math.min(f.gap, 250); return false }
    this.long = f.gap < 400 ? 0 : this.long + 1; if (f.gap < 400 || this.long > 2) { this.f.push(f); this.span += f.gap } // longer than that is a page that was hidden, or a shader being built, unless it goes on
    if (this.span >= WINDOW && this.f.length >= 6) this.judge(sync)
    if (!this.want || !calm) return false
    const w = this.want; if (w.cap) { this.top = Math.min(this.top, this.at - 1); const young = this.tv && this.age < YOUNG && this.why !== ROOMY /* else it had its chance */; this.rest = young ? 8000 : this.tv ? 40000 * 4 ** this.fails : 45000 * (this.fails + 1); if (!young) this.fails++ } this.trial = this.tv && (w.why === ROOMY || this.trial && w.beats !== undefined) ? TRIAL : 0; this.at = w.at; this.half = w.half; this.beats = w.beats ?? this.beats; this.why = w.why; this.guess = w.guess ?? null; this.want = null; this.f = []; this.span = 0; this.wait = SETTLE; this.good = this.bad = 0; return true
  }
  /** The graphics gave up. A TV device comes back one step lower and stays there, or at the very bottom if it happens again; a computer's was most likely asleep, and gets one more go as it was. */
  fail(hard = false) { const n = ++this.falls; if (!hard && n < 2 && !this.tv) return; this.at = this.top = hard || n > 1 ? 0 : Math.max(0, this.at - 1); this.half ||= this.tv; this.fast = false; this.over = true; this.why = 'the picture was lost'; this.fresh() }
  private falls = 0
  /** how long one frame should take */
  aim(sync: number) { return this.half ? Math.max(1, Math.round(33.34 / sync)) * sync : Math.max(sync, 16.6) }

  private judge(sync: number) {
    const F = this.f, P = this.aim(sync), G = F.filter(f => f.gpu !== null).map(f => f.gpu!), long = F.length > 19 ? Math.max(...F.map(f => f.gap)) : 0 /* one stop a second is no pace, and a smaller picture wouldn't cure it */, s: Look = { gap: (F.reduce((n, f) => n + f.gap, 0) - long) / (F.length - (long ? 1 : 0)), rough: F.some(f => f.rough), late: F.filter(f => f.gap > P * 1.27).length / F.length, busy: mid(F.map(f => f.busy)), gpu: G.length > 1 ? mid(G) : null, copy: mid(F.map(f => f.copy ?? 0)), n: F.length }
    const tried = this.trial > 0; if (tried) this.trial--; const slow = s.late > (tried ? .1 : .2) || s.gap > P * 1.18; if (slow && s.gpu !== null && !s.rough && (s.gpu > s.gap * 1.4 || s.busy + s.gpu < s.gap * .55 && !s.copy)) this.doubt = true; if (this.doubt) s.gpu = null // that can't be: some drivers' timers only make numbers up
    this.seen = s; this.f = []; this.span = 0; const g = this.guess; this.guess = null; this.want = null
    this.bad = slow ? this.bad + 1 : 0; this.good = slow ? 0 : this.good + 1
    if (g && slow && s.gap > g.gap * .92) { this.useless = true; this.limit = 'processor'; this.top = g.from; this.go(g.from, this.half, 'a smaller picture didn’t help'); return } // so it wasn't the graphics
    if (s.copy && this.fetch(s, P, sync, slow)) return
    if (slow && tried && this.at && s.gap < 400) { this.limit = s.busy > P * .7 ? 'processor' : 'graphics'; this.go(this.at - 1, this.half, 'sharper was too much', true); return }
    if (slow) this.down(s, P); else { if (s.late < .06) this.limit = ''; this.up(s, P, sync) }
  }

  /** When to fetch a picture. At once is tried early on, and kept if it's then up before the next beat, as it's seen sooner, or if it costs the page less anyway, as it does on some machines. Later is for a page with no time to wait for the graphics. True if that is what has to change. */
  private fetch(s: Look, P: number, sync: number, slow: boolean) {
    const beat = Math.max(sync, 8), w = this.beats, lines = this.steps[this.at].tall, was = this.was, set = (beats: number, why: string) => { this.want = { at: this.at, half: this.half, why, beats }; return true }; this.was = 0
    if (!w) { if (was) this.cheap = !slow && s.busy < was * .97; if (this.cheap || !slow && s.busy < beat * .9) return false; this.soon = lines; return set(1, 'the picture is fetched a beat later') }
    if (w > 1) { if (!was || !slow || s.busy < was * .93 || s.gap < this.pace * .95) return false; this.never = true; return set(1, 'fetching it later didn’t help') }
    if (slow && lines < this.soon && s.gpu !== null && s.copy > s.gpu * 2 + 4) { this.was = s.busy; return set(0, 'the picture is fetched at once') } // waiting can't take longer than that
    if (slow && !this.never && this.share(0) > .99 /* a smaller picture comes first */ && s.busy > P * .8 && s.copy > P * .25) { this.was = s.busy; this.pace = s.gap; return set(2, 'the picture is fetched a beat later') }
    if (this.good > 1 && lines < this.soon && s.busy + (s.gpu ?? 4) < P * .85) { this.was = s.busy; return set(0, 'the picture is fetched at once') } return false
  }

  private down(s: Look, P: number) {
    const cpu = s.busy > P * .8, known = s.gpu !== null && !(s.rough && s.gpu > P * .72) /* else it's only a wait, and may be for anything */ ? s.gpu : null, gpu = known !== null && known > P * .72, S = this.steps, sun = this.step.sun === 2; this.limit = cpu && !(gpu && known! > s.busy) ? 'processor' : known !== null && !gpu || this.useless ? 'processor' : 'graphics'
    if (this.bad < 2 && (s.gap < P * 1.5 || this.age < 10000)) return // once can be anything, and more so while the page is still loading
    if (this.limit === 'processor') {
      if (sun) this.go(this.at - 1, this.half, 'processor: shadows kept'); // a shadow is everything drawn once more
      else if (!this.half && (this.tv || !s.copy)) { this.fast = false; this.go(this.at, true, 'processor: an even 30') }
      else if (s.copy && s.busy > P * .7) { const left = (n: number) => s.busy - s.copy * (1 - this.share(n)); let to = this.at; while (to > 0 && (this.share(to) === 1 || left(to) > P * .7)) to--; while (to < this.at && this.share(to + 1) === this.share(to)) to++; if (left(to) < s.busy * .9) this.go(to, this.half, 'processor: less to copy', true); else if (!this.half) { this.fast = false; this.go(this.at, true, 'processor: an even 30') } } return
    }
    if (!this.half && this.tv) { this.fast = false; if ((known ?? s.gap) < P * 1.7) { this.go(this.at, true, 'graphics: an even 30'); return } }
    // As far down as it takes, in one go: the cost of each step is known well enough for that.
    const now = known ?? s.gap, half = this.half || this.tv, aim = half ? Math.max(P, 33) : P; let to = this.at; while (to > 0 && (to === this.at || now * S[to].cost / this.step.cost > aim * .85)) to--
    if (to === this.at) { if (!this.half) { this.fast = false; this.go(to, true, 'graphics: an even 30') } return }
    if (known === null && this.why === ROOMY && !this.tv) this.over = true // tried, and that's that
    this.go(to, half, 'graphics', true, known === null ? { from: this.at, gap: s.gap } : undefined)
  }

  private up(s: Look, P: number, sync: number) {
    if (this.good < (this.tv && !this.fails ? 2 : 6)) return
    // What it once couldn't do gets another chance: on a computer only twice, on a TV ever more seldom, and once more with every new game.
    if (this.top < this.steps.length - 1 && this.at === this.top && this.rest <= 0 && !this.over && this.fails < (this.tv || s.gpu !== null ? 3 : 2)) this.top++
    const n = this.steps[this.at + 1]; if (n && this.at < this.top) {
      // Where the graphics can't be timed, only trying tells. It's looked at closely then, and undone within a second or two.
      const by = s.gpu === null ? Infinity : s.gpu * n.cost / this.step.cost, tryIt = this.tv ? this.good > 2 && s.late < .04 && (s.gpu === null || by < P * 1.5) : this.good > 8 && s.late === 0, g = by < P * ROOM ? by : (s.gpu === null || s.rough) && tryIt ? 0 : Infinity
      if (g < P * ROOM && (n.sun < 2 || s.busy < P * .5) && (!s.copy || s.busy + s.copy * (this.share(this.at + 1) / this.part - 1) < P * (this.tv ? .7 : .55))) { this.go(this.at + 1, this.half, ROOMY); return } }
    if (this.half && this.fast && sync < 25) { const one = Math.max(sync, 16.6); if (s.gpu !== null && s.gpu < one * ROOM && s.busy < one * ROOM) this.go(this.at, false, 'room for every frame') }
  }
  /** cap: it can't do better than one below this, as far as we know */
  private go(at: number, half: boolean, why: string, cap = false, guess?: { from: number; gap: number }) { if (at === this.at && half === this.half) return; this.want = { at, half, why, cap, guess } }

  /** Whether a TV device would still run evenly with the screen split n ways, going by what one view costs now. Each more view adds about this much. */
  can(n: number) { const s = this.seen; if (n < 2 || !this.tv) return true; if (!s) return false; const low = this.steps[0].cost / this.step.cost, k = this.yes[n] ? .9 : 1.05 /* what it said stays said, or the phones' menus would change with every second's figures */; return this.yes[n] = ((s.busy - s.copy) * (1 + (n - 1) * .45) + s.copy * this.share(0)) * k < 27 && (s.gpu ?? 10) * low * (1 + (n - 1) * .3) * k < 28 }
}
