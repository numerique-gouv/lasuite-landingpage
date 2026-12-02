import type { NextApiRequest } from 'next'

/**
 * Light anti-abuse helpers for the public signup forms (no CAPTCHA):
 * client IP, in-memory rate limiting and bot detection.
 */

export const getClientIp = (req: NextApiRequest): string => {
  const forwarded = req.headers['x-forwarded-for']
  if (forwarded) {
    return (typeof forwarded === 'string' ? forwarded : forwarded[0])
      .split(',')[0]
      .trim()
  }
  return req.socket.remoteAddress || 'unknown'
}

/** In-memory sliding-window rate limiter (per server instance). */
export const createRateLimiter = ({
  windowMs,
  max,
}: {
  windowMs: number
  max: number
}) => {
  const hits = new Map<string, number[]>()
  return (key: string): boolean => {
    const now = Date.now()
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs)
    recent.push(now)
    hits.set(key, recent)
    // keep the map small
    if (hits.size > 5_000) {
      hits.forEach((times, k) => {
        if (!times.some((t) => now - t < windowMs)) hits.delete(k)
      })
    }
    return recent.length > max
  }
}

/** Minimum time a human needs to fill the form. */
const MIN_FILL_MS = 2_000

/**
 * True when the submission looks automated: the hidden honeypot field is
 * filled, or the form was submitted too fast after the page load.
 */
export const looksLikeBot = ({
  honeypot,
  startedAt,
}: {
  honeypot?: string
  startedAt?: number
}) =>
  !!honeypot ||
  (typeof startedAt === 'number' && Date.now() - startedAt < MIN_FILL_MS)
