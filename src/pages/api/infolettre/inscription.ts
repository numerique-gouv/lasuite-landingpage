import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { addContactToLists, isBrevoConfigured } from '@/lib/brevo/client'
import { createRateLimiter, getClientIp, looksLikeBot } from '@/lib/signupGuard'

const schema = z.object({
  email: z
    .email('Adresse e-mail invalide. Exemple : prenom.nom@ministere.gouv.fr')
    .max(254),
  // honeypot: must stay empty
  website: z.string().optional(),
  startedAt: z.number().optional(),
})

export type NewsletterSignupResponse =
  | { status: 'success' }
  | {
      status: 'error'
      code: 'invalid' | 'rate_limited' | 'unavailable' | 'method_not_allowed'
      fields?: Record<string, string>
    }

const isRateLimited = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 })

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<NewsletterSignupResponse>
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ status: 'error', code: 'method_not_allowed' })
  }

  const listId = Number(process.env.BREVO_NEWSLETTER_LIST_ID)
  if (!isBrevoConfigured() || !listId) {
    console.error('[infolettre] Brevo is not configured')
    return res.status(503).json({ status: 'error', code: 'unavailable' })
  }

  const parsed = schema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      status: 'error',
      code: 'invalid',
      fields: { email: parsed.error.issues[0]?.message ?? 'Champ invalide.' },
    })
  }

  if (isRateLimited(getClientIp(req))) {
    return res.status(429).json({ status: 'error', code: 'rate_limited' })
  }

  // Bots get a fake success so they do not retry
  if (
    looksLikeBot({
      honeypot: parsed.data.website,
      startedAt: parsed.data.startedAt,
    })
  ) {
    return res.status(200).json({ status: 'success' })
  }

  try {
    await addContactToLists({
      email: parsed.data.email.toLowerCase(),
      listIds: [listId],
    })
    return res.status(200).json({ status: 'success' })
  } catch (error) {
    console.error('[infolettre] Brevo signup failed:', error)
    return res.status(502).json({ status: 'error', code: 'unavailable' })
  }
}
