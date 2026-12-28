import type { Quaternion } from 'three'
import type { Stage } from './stage'
import type { Person } from './person'
import type { Timing } from '../sports/timing'
/** One player. Two players can share a phone and pass it on. */
export type Who = { id: string; phone: string; name: string; color: string; /** place in the line-up */ look: number; /** what they're wearing, as in fit.ts */ fit: string; /** what they asked for, if someone else had that shirt */ wish?: string }
export type Cue = { big: string; sub?: string; mode?: 'swing' | 'tap' | 'aim' | 'menu' | 'golf' | 'flick'; /** golf: the slowest swing that counts, deg/s */ min?: number; /** golf: how far back is far enough, degrees */ zone?: [number, number]; name?: string; color?: string; choices?: { k: string; label: string; sub?: string; on?: boolean }[]; quit?: boolean; buzz?: number | number[]; key?: string; /** Stats are on, so the phone may show its own */ stats?: boolean }
export type Reply = { hit?: boolean; power?: number; say?: string; buzz?: number | number[]; snd?: string }
export type Rank = { id: string | null; name: string; color: string; score: string; won: boolean; note?: string }
/** at, from and to are ms from the perfect moment: where we are, and the part that counts. lead is how long the run-up to it is. */
export type Meter = { at: number; lead: number; from: number; to: number; word: string; done?: string }
/** what a golfer's phone is doing right now: degrees taken back, deg/s, and whether a thumb is down */
export type Feel = { back: number; /** how far back this swing got */ far: number; speed: number; held: boolean }
/** someone who has to do something now, and how to do it with their hands */
export type Todo = { id: string; /** which skill it is: batting, bowling */ k: string; text: string; /** whose part of the screen */ v?: number; /** worth knowing, but it isn't their go yet */ soft?: boolean; /** everyone is waiting for them: say it, learnt or not */ now?: boolean }
export type Ctx = {
  /** the clock ticks run on, which the clips slow down */ now(): number
  stage: Stage; timing: Timing; people: Who[]; quick: boolean; versus: boolean
  body(id: string): Person; local(i: number): Person
  /** the phone in this player's hand, if we've heard from it lately */
  live(id: string): Quaternion | null
  feel(id: string): Feel | null; away(id: string): boolean; /** how long to wait for someone who is away before their go plays itself, ms */ patience?(id: string): number
  /** split says whose part of the screen, or nobody's: all of it */ say(big: string, sub?: string, ms?: number, split?: number): void; /** a word that pops up at a spot in the yard */
  tip(text: string, p: [number, number, number], color?: string, split?: number): void
  /** show when a swing or a tap will count */ readonly guides: boolean; /** a bar that runs up to the moment to let go, or null for none */ meter(m: Meter | null): void; /** everyone with a phone plays at once, each in their own part of the screen: bowling and golf */ together: boolean
  /** shut the fence, change something behind it, drop the fence */ wipe(f: () => void): void
  reply(id: string, r: Reply): void; log(o: any): void
}
export interface Sport {
  tick(t: number, dt: number): void
  /** whose turn it is on this phone */
  actor(phone: string): string | null
  swing(id: string, T: number, n: number, t: number): void
  confirm(id: string, n: number, T: number, power: number, rise: number, twist: number): void
  /** a movement too small to be a swing */ small?(id: string, T: number): void
  press?(id: string, T: number, t: number): void; aim?(id: string, d: number, t: number): void; pick?(id: string, c: string): void
  /** crokinole: along the line, and a finger flick, with the bit of aiming that was really the flick */ slide?(id: string, d: number): void; flick?(id: string, power: number, undo: number, t: number): void
  /** move on from a replay */ skip?(): void
  /** who the game is waiting for, and what they should do */ todo?(): Todo[]; /** how far along it is, for someone waiting for the next one */ progress?(): string
  /** nobody is swinging and nothing is flying: the picture may change its quality */ readonly calm: boolean
  cue(id: string): Cue; hud(): string; readonly over: boolean; ranks(): Rank[]; headline(): string; dispose(): void
}
export const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
export const any = <X>(a: X[]) => a[Math.floor(Math.random() * a.length)]
