// Clock times in the place you are looking from, which may not be where your phone is.
import { S } from './state.js'

const DAY = 864e5, made = new Map(), known = z => { try { return new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', era: 'short' }) } catch { return null } }
const fmt = z => { if (!made.has(z)) made.set(z, known(z)); return made.get(z) }
/** the chosen place's time zone, or undefined to use the phone's own */
export const zone = () => S.loc.tz && fmt(S.loc.tz) ? S.loc.tz : undefined
/** milliseconds the local clock runs ahead of universal time at that moment */
export function offset(ms, z = zone()) {
  if (!z) return -new Date(ms).getTimezoneOffset() * 6e4
  const p = Object.fromEntries(fmt(z).formatToParts(ms).map(x => [x.type, x.value])), d = new Date(0); d.setUTCFullYear(/^B/.test(p.era) ? 1 - p.year : +p.year, p.month - 1, p.day); d.setUTCHours(p.hour, p.minute)
  return Math.round((d - ms) / 6e4) * 6e4
}
/** true when the place keeps different hours from the phone */
export const abroad = ms => !!zone() && offset(ms) !== offset(ms, null)
/** a Date whose UTC fields read as the local wall clock, and the way back */
export const wall = ms => new Date(ms + offset(ms))
export const fromWall = w => { const t = w - offset(w); return w - offset(t) }
export const nextMidnight = ms => fromWall((Math.floor(+wall(ms) / DAY) + 1) * DAY)
/** the next full hour on the local clock (some places run half an hour off) */
export const nextHour = ms => { const o = offset(ms); return Math.ceil((ms + o) / 36e5) * 36e5 - o }
export const say = (ms, o) => new Date(ms).toLocaleString([], { ...o, timeZone: zone() })
export const clock = ms => say(ms, { hour: 'numeric', minute: '2-digit' })
export const hour = ms => say(ms, { hour: 'numeric' })
