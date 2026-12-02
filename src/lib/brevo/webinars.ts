/**
 * Webinar sessions offered on /webinaires.
 *
 * Source of truth: the Brevo folder BREVO_WEBINAR_FOLDER_ID. Every list in
 * that folder is a session, named with a strict, machine-readable format:
 *
 *   AAAA-MM-JJ HH:MM | Titre        (Paris time)
 *   2026-12-10 10:00 | Présentation de Visio
 *
 * Lists whose name does not follow this format are ignored (and logged).
 * Sessions are hidden as soon as they start, or when marked as full with a
 * "complet" segment (case-insensitive), e.g.:
 *
 *   2026-12-10 10:00 | Présentation de Visio | complet
 *
 * "[complet]" or "(complet)" anywhere in the name also work. A title that
 * merely contains the word ("Le guide complet de Docs") is not affected.
 */
import { getFolderLists, type BrevoList } from './client'

const TIME_ZONE = 'Europe/Paris'
const CACHE_TTL_MS = 60_000

export type WebinarSession = {
  /** Brevo list id */
  id: number
  title: string
  /** ISO date (UTC) of the session start */
  startsAt: string
  /** Display labels, computed server-side in Paris time */
  weekday: string // "mer."
  day: string // "10"
  month: string // "déc."
  dateLabel: string // "mercredi 10 décembre"
  time: string // "10h" / "10h30"
}

const NAME_RE =
  /^\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*\|\s*(.+?)\s*$/

/** Offset (ms) between Paris local time and UTC at a given instant. */
const parisOffsetMs = (utcMs: number) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(utcMs))
      .map((p) => [p.type, p.value])
  )
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  )
  return asUtc - utcMs
}

/** Converts a Paris wall-clock time to a UTC timestamp. */
const parisToUtcMs = (
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number
) => {
  const wallClock = Date.UTC(y, mo - 1, d, h, mi)
  const firstGuess = wallClock - parisOffsetMs(wallClock)
  // second pass handles DST transitions
  return wallClock - parisOffsetMs(firstGuess)
}

const fr = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, ...options })

const FULL_WORD = /^compl[eè]te?$/i
const FULL_BRACKETS = /[[(]\s*compl[eè]te?\s*[\])]/i

/** True when the list name marks the session as full ("| complet"). */
export const isFull = (name: string) =>
  FULL_BRACKETS.test(name) ||
  name
    .split('|')
    .slice(2)
    .some((segment) => FULL_WORD.test(segment.trim()))

/** Parses a list name; returns null if it does not follow the convention. */
export const parseSession = (list: BrevoList): WebinarSession | null => {
  const m = list.name.match(NAME_RE)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1, 6).map(Number)
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null

  const startsAtMs = parisToUtcMs(y, mo, d, h, mi)
  const date = new Date(startsAtMs)
  // reject impossible dates like 2026-02-31
  if (fr({ day: 'numeric' }).format(date) !== String(d)) return null

  return {
    id: list.id,
    title: m[6],
    startsAt: date.toISOString(),
    weekday: fr({ weekday: 'short' }).format(date),
    day: String(d),
    month: fr({ month: 'short' }).format(date),
    dateLabel: fr({ weekday: 'long', day: 'numeric', month: 'long' }).format(
      date
    ),
    time: `${h}h${mi ? String(mi).padStart(2, '0') : ''}`,
  }
}

let cache: { at: number; sessions: WebinarSession[] } | null = null

const loadSessions = async (): Promise<WebinarSession[]> => {
  const folderId = Number(process.env.BREVO_WEBINAR_FOLDER_ID)
  if (!folderId) throw new Error('BREVO_WEBINAR_FOLDER_ID is not set')

  const lists = await getFolderLists(folderId)
  const sessions: WebinarSession[] = []
  for (const list of lists) {
    // full sessions are hidden (and refused by the signup route)
    if (isFull(list.name)) continue
    const session = parseSession(list)
    if (session) sessions.push(session)
    else
      console.warn(
        `[webinaires] Brevo list ${list.id} ignored, name must be "AAAA-MM-JJ HH:MM | Titre": "${list.name}"`
      )
  }
  return sessions.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
}

/**
 * Upcoming sessions (not started yet, not full), sorted by date.
 * Brevo is queried at most once per minute per server instance.
 */
export const getUpcomingSessions = async (
  now: Date = new Date()
): Promise<WebinarSession[]> => {
  if (!cache || Date.now() - cache.at > CACHE_TTL_MS) {
    cache = { at: Date.now(), sessions: await loadSessions() }
  }
  const nowIso = now.toISOString()
  return cache.sessions.filter((s) => s.startsAt > nowIso)
}
