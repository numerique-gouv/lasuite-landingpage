import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import {
  addContactToLists,
  isBrevoConfigured,
  trackEvent,
} from '@/lib/brevo/client'
import { getUpcomingSessions } from '@/lib/brevo/webinars'
import { createRateLimiter, getClientIp, looksLikeBot } from '@/lib/signupGuard'

const REQUIRED = 'Vous devez renseigner ce champ.'

const schema = z.object({
  firstName: z.string().trim().min(1, REQUIRED).max(200),
  lastName: z.string().trim().min(1, REQUIRED).max(200),
  jobTitle: z.string().trim().min(1, REQUIRED).max(200),
  email: z
    .email('Adresse e-mail invalide. Exemple : prenom.nom@ministere.gouv.fr')
    .max(254),
  sessionIds: z
    .array(z.number().int().positive())
    .min(1, 'Choisissez au moins une session.')
    .max(50),
  consent: z.literal(true, 'Votre consentement est nécessaire.'),
  // honeypot: must stay empty
  website: z.string().optional(),
  startedAt: z.number().optional(),
})

export type WebinarSignupResponse =
  | { status: 'success' }
  | {
      status: 'error'
      code:
        | 'invalid'
        | 'session_closed'
        | 'rate_limited'
        | 'unavailable'
        | 'method_not_allowed'
      fields?: Record<string, string>
    }

const isRateLimited = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 })

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<WebinarSignupResponse>
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ status: 'error', code: 'method_not_allowed' })
  }

  const consentListId = Number(process.env.BREVO_WEBINAR_CONSENT_LIST_ID) || 0
  if (!isBrevoConfigured() || !process.env.BREVO_WEBINAR_FOLDER_ID) {
    console.error('[webinaires] Brevo is not configured')
    return res.status(503).json({ status: 'error', code: 'unavailable' })
  }

  const parsed = schema.safeParse(req.body)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form')
      fields[key] ??= issue.message
    }
    return res.status(400).json({ status: 'error', code: 'invalid', fields })
  }
  const data = parsed.data

  if (isRateLimited(getClientIp(req))) {
    return res.status(429).json({ status: 'error', code: 'rate_limited' })
  }

  // Bots get a fake success so they do not retry
  if (looksLikeBot({ honeypot: data.website, startedAt: data.startedAt })) {
    return res.status(200).json({ status: 'success' })
  }

  try {
    // Only upcoming sessions of the webinar folder can be subscribed to
    const upcoming = await getUpcomingSessions()
    const sessionIds = [...new Set(data.sessionIds)]
    const sessions = upcoming.filter((s) => sessionIds.includes(s.id))
    if (sessions.length !== sessionIds.length) {
      return res.status(409).json({ status: 'error', code: 'session_closed' })
    }

    const email = data.email.toLowerCase()
    await addContactToLists({
      email,
      listIds: consentListId ? [...sessionIds, consentListId] : sessionIds,
      attributes: {
        NOM: data.lastName,
        PRENOM: data.firstName,
        JOB_TITLE: data.jobTitle,
      },
    })

    // Triggers the Brevo automation (confirmation email…), whatever the
    // sessions are. A failure here must not fail the signup itself.
    await trackEvent({
      email,
      name: 'webinar_signup',
      properties: {
        first_name: data.firstName,
        sessions: sessions.map((s) => ({
          list_id: s.id,
          title: s.title,
          date: s.dateLabel,
          time: s.time,
          starts_at: s.startsAt,
        })),
      },
    }).catch((error) =>
      console.error('[webinaires] Brevo webinar_signup event failed:', error)
    )

    return res.status(200).json({ status: 'success' })
  } catch (error) {
    console.error('[webinaires] Brevo signup failed:', error)
    return res.status(502).json({ status: 'error', code: 'unavailable' })
  }
}
