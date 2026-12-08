/**
 * Minimal server-side client for the Brevo API v3.
 * Server only: it reads BREVO_API_KEY, which must never reach the browser.
 *
 * https://developers.brevo.com/reference
 */

const DEFAULT_BASE_URL = 'https://api.brevo.com/v3'
const TIMEOUT_MS = 8_000

export class BrevoError extends Error {
  constructor(
    public status: number,
    public code?: string,
    message?: string
  ) {
    super(message || `Brevo API error ${status}${code ? ` (${code})` : ''}`)
    this.name = 'BrevoError'
  }
}

export const isBrevoConfigured = () => !!process.env.BREVO_API_KEY

const brevoRequest = async <T = unknown>(
  path: string,
  { method = 'GET', body }: { method?: string; body?: unknown } = {}
): Promise<T | null> => {
  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) throw new BrevoError(0, 'not_configured')

  // BREVO_API_URL is only meant for local testing against a mock server
  const baseUrl = (process.env.BREVO_API_URL || DEFAULT_BASE_URL).replace(
    /\/+$/,
    ''
  )

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      'api-key': apiKey,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new BrevoError(res.status, data?.code, data?.message)
  return data as T
}

export type BrevoList = { id: number; name: string }

/** All the contact lists of a Brevo folder. */
export const getFolderLists = async (
  folderId: number
): Promise<BrevoList[]> => {
  const limit = 50
  const lists: BrevoList[] = []
  for (let offset = 0; offset < 1_000; offset += limit) {
    const data = await brevoRequest<{ count?: number; lists?: BrevoList[] }>(
      `/contacts/folders/${folderId}/lists?limit=${limit}&offset=${offset}&sort=asc`
    )
    const page = data?.lists ?? []
    lists.push(...page.map(({ id, name }) => ({ id, name })))
    if (page.length < limit) break
  }
  return lists
}

/**
 * Adds a contact to the given lists, creating the contact if needed.
 *
 * It never removes the contact from any other list: an existing contact is
 * updated with `PUT /contacts/{email}`, whose `listIds` only adds (removing
 * would require `unlinkListIds`, which we never send).
 *
 * Attributes are only set when the contact is created: an existing contact's
 * data (name, job title…) is never overwritten, since anyone can submit any
 * email address.
 */
export const addContactToLists = async ({
  email,
  listIds,
  attributes,
}: {
  email: string
  listIds: number[]
  attributes?: Record<string, string>
}): Promise<'created' | 'updated'> => {
  try {
    await brevoRequest('/contacts', {
      method: 'POST',
      body: { email, attributes, listIds, updateEnabled: false },
    })
    return 'created'
  } catch (error) {
    const alreadyExists =
      error instanceof BrevoError &&
      error.status === 400 &&
      (error.code === 'duplicate_parameter' || /exist/i.test(error.message))
    if (!alreadyExists) throw error
  }

  await brevoRequest(
    `/contacts/${encodeURIComponent(email)}?identifierType=email_id`,
    { method: 'PUT', body: { listIds } }
  )
  return 'updated'
}

/**
 * Sends a custom event for a contact, e.g. to trigger a Brevo automation
 * ("custom event" entry point) without depending on list ids.
 * The contact must already exist.
 *
 * https://developers.brevo.com/reference/createevent
 */
export const trackEvent = async ({
  email,
  name,
  properties,
}: {
  email: string
  name: string
  properties?: Record<string, unknown>
}) => {
  await brevoRequest('/events', {
    method: 'POST',
    body: {
      event_name: name,
      identifiers: { email_id: email },
      event_properties: properties,
    },
  })
}
