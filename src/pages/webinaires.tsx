import Image from 'next/image'
import type { GetServerSideProps } from 'next'
import { FormEvent, useEffect, useId, useRef, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Button } from '@/components/ui-kit-v2/Button'
import { SupportField } from '@/components/support/SupportField'
import { CONTACT_EMAIL, NEWSLETTER_PAGE } from '@/constant'
import { getUpcomingSessions, type WebinarSession } from '@/lib/brevo/webinars'
import type { WebinarSignupResponse } from '@/pages/api/webinaires/inscription'
import WelcomeLaSuite from '@/assets/welcomesuite.png'

/**
 * Sessions come from the Brevo folder BREVO_WEBINAR_FOLDER_ID (one list per
 * session, see src/lib/brevo/webinars.ts). They are read on each page load
 * (cached one minute server-side), so adding a list in Brevo is enough.
 * Signups go through /api/webinaires/inscription: the browser never talks to
 * Brevo directly.
 */
type Props = { sessions: WebinarSession[] | null }

export const getServerSideProps: GetServerSideProps<Props> = async () => {
  try {
    return { props: { sessions: await getUpcomingSessions() } }
  } catch (error) {
    console.error('[webinaires] unable to load sessions from Brevo:', error)
    return { props: { sessions: null } }
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REQUIRED = 'Vous devez renseigner ce champ.'

type Fields = {
  firstName: string
  lastName: string
  jobTitle: string
  email: string
}

type Errors = Partial<Record<keyof Fields | 'sessions' | 'consent', string>>

type Status = 'idle' | 'submitting' | 'success' | 'error'

const ERROR_MESSAGES: Record<string, string> = {
  session_closed:
    "Une des sessions choisies n'est plus ouverte aux inscriptions. Rechargez la page pour voir les sessions à venir.",
  rate_limited:
    'Trop de tentatives depuis votre connexion. Réessayez dans quelques minutes.',
  unavailable:
    "Nous n'avons pas pu enregistrer votre inscription. Réessayez dans quelques minutes.",
}

const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
    <path
      d="M2.5 6.2 4.9 8.5 9.5 3.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const Checkbox = ({ checked }: { checked: boolean }) => (
  <span
    aria-hidden
    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
      checked
        ? 'border-brand-550 bg-brand-550 text-white'
        : 'border-gray-300 bg-white text-transparent'
    }`}
  >
    <CheckIcon />
  </span>
)

const DateTile = ({
  session,
  active = false,
}: {
  session: WebinarSession
  active?: boolean
}) => (
  // Small "calendar page": colored weekday band, big day, month below
  <span
    aria-hidden
    className={`flex w-12 shrink-0 flex-col overflow-hidden rounded-lg border bg-white text-center leading-none shadow-[0_1px_2px_rgba(34,38,49,0.08)] transition-colors ${
      active ? 'border-brand-550' : 'border-gray-100'
    }`}
  >
    <span
      className={`py-[2px] text-[10px] font-bold uppercase tracking-[0.08em] text-white transition-colors ${
        active ? 'bg-brand-650' : 'bg-brand-550'
      }`}
    >
      {session.weekday.replace('.', '')}
    </span>
    <span className="pt-1 text-[19px] font-extrabold tabular-nums text-gray-850">
      {session.day}
    </span>
    <span className="pb-1 pt-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-gray-550">
      {session.month.replace('.', '')}
    </span>
  </span>
)

const SessionOption = ({
  session,
  checked,
  onToggle,
}: {
  session: WebinarSession
  checked: boolean
  onToggle: () => void
}) => (
  <label
    className={`flex cursor-pointer items-center gap-3 rounded-md border p-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-550 ${
      checked
        ? 'border-brand-550 bg-brand-050'
        : 'border-gray-100 bg-white hover:bg-gray-025'
    }`}
  >
    <input
      type="checkbox"
      className="sr-only"
      value={session.id}
      checked={checked}
      onChange={onToggle}
      data-session
      aria-label={`${session.dateLabel} à ${session.time} : ${session.title}`}
    />
    <DateTile session={session} active={checked} />
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-xs font-medium text-gray-550">
        {session.time} · heure de Paris
      </span>
      <span className="text-sm font-medium leading-5 text-gray-850">
        {session.title}
      </span>
    </span>
    <Checkbox checked={checked} />
  </label>
)

const sessionsLabel = (n: number) =>
  n > 1 ? `${n} sessions sélectionnées` : `${n} session sélectionnée`

/** "Étape 1 sur 2" indicator, with a progress bar */
const StepIndicator = ({ step }: { step: 1 | 2 }) => (
  <div className="mb-4">
    <p className="text-xs font-medium text-gray-550">Étape {step} sur 2</p>
    <div className="mt-1.5 flex gap-1.5" aria-hidden>
      <span className="h-1 flex-1 rounded-full bg-brand-550" />
      <span
        className={`h-1 flex-1 rounded-full transition-colors ${
          step === 2 ? 'bg-brand-550' : 'bg-gray-100'
        }`}
      />
    </div>
  </div>
)

export default function Webinaires({ sessions: availableSessions }: Props) {
  const [step, setStep] = useState<1 | 2>(1)
  const [fields, setFields] = useState<Fields>({
    firstName: '',
    lastName: '',
    jobTitle: '',
    email: '',
  })
  const [selected, setSelected] = useState<number[]>([])
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [status, setStatus] = useState<Status>('idle')
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const honeypotRef = useRef<HTMLInputElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const stepTitleRef = useRef<HTMLHeadingElement>(null)
  const startedAt = useRef(0)
  const stepChanged = useRef(false)
  const sessionsErrorId = useId()
  const consentErrorId = useId()

  useEffect(() => {
    startedAt.current = Date.now()
  }, [])

  // On step change: bring the card back into view and move focus to the
  // step title, so keyboard and screen reader users follow along
  useEffect(() => {
    if (!stepChanged.current) return
    stepChanged.current = false
    const card = cardRef.current
    if (card && card.getBoundingClientRect().top < 0) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    stepTitleRef.current?.focus({ preventScroll: true })
  }, [step])

  const goToStep = (next: 1 | 2) => {
    stepChanged.current = true
    setStep(next)
  }

  const setField = (key: keyof Fields) => (value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const toggleSession = (id: number) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]
    )
    if (errors.sessions) setErrors((prev) => ({ ...prev, sessions: undefined }))
  }

  const validateInfo = (): Errors => {
    const next: Errors = {}
    if (!fields.firstName.trim()) next.firstName = REQUIRED
    if (!fields.lastName.trim()) next.lastName = REQUIRED
    if (!fields.jobTitle.trim()) next.jobTitle = REQUIRED
    if (!fields.email.trim()) next.email = REQUIRED
    else if (!EMAIL_RE.test(fields.email.trim()))
      next.email =
        'Adresse e-mail invalide. Exemple : prenom.nom@ministere.gouv.fr'
    if (!consent) next.consent = 'Votre consentement est nécessaire.'
    return next
  }

  const focusFirstError = (errs: Errors) => {
    const first = Object.keys(errs)[0]
    if (!first) return
    const target =
      first === 'sessions' || first === 'consent'
        ? document.querySelector<HTMLInputElement>(
            first === 'sessions' ? 'input[data-session]' : 'input[data-consent]'
          )
        : document.getElementById(`webinaires-${first}`)
    target?.focus()
  }

  const continueToInfo = () => {
    if (selected.length === 0) {
      const errs = { sessions: 'Choisissez au moins une session.' }
      setErrors(errs)
      focusFirstError(errs)
      return
    }
    setErrorCode(null)
    goToStep(2)
  }

  const backToSessions = () => {
    setErrorCode(null)
    goToStep(1)
  }

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // Enter on step 1 = "Continuer"
    if (step === 1) return continueToInfo()
    if (status === 'submitting') return

    const nextErrors = validateInfo()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors)
      return
    }

    setStatus('submitting')
    setErrorCode(null)
    try {
      const res = await fetch('/api/webinaires/inscription', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: fields.firstName.trim(),
          lastName: fields.lastName.trim(),
          jobTitle: fields.jobTitle.trim(),
          email: fields.email.trim(),
          sessionIds: selected,
          consent,
          website: honeypotRef.current?.value ?? '',
          startedAt: startedAt.current || undefined,
        }),
      })
      const data: WebinarSignupResponse | null = await res
        .json()
        .catch(() => null)
      if (data?.status === 'success') {
        setStatus('success')
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      setStatus('error')
      if (data?.status === 'error' && data.code === 'invalid' && data.fields) {
        const { sessionIds, ...rest } = data.fields
        if (sessionIds) {
          setErrors({ sessions: sessionIds })
          goToStep(1)
        } else {
          setErrors(rest as Errors)
          focusFirstError(rest as Errors)
        }
        setStatus('idle')
        return
      }
      const code = data?.status === 'error' ? data.code : 'unavailable'
      setErrorCode(code)
      // a session closed meanwhile: back to the session choice
      if (code === 'session_closed') goToStep(1)
    } catch {
      setErrorCode('unavailable')
      setStatus('error')
    }
  }

  const selectedSessions = (availableSessions ?? []).filter((s) =>
    selected.includes(s.id)
  )

  if (status === 'success') {
    return (
      <Layout title="Webinaires">
        <div className="mx-auto w-full max-w-[480px] flex-1 px-4 py-8 md:py-16">
          <div className="rounded-lg border border-gray-100 bg-white p-6 text-center md:p-8">
            <Image
              className="mx-auto"
              src={WelcomeLaSuite}
              width={200}
              alt=""
            />
            <h1
              className="mt-4 text-[22px] font-bold text-gray-850"
              tabIndex={-1}
              ref={(el) => el?.focus()}
            >
              Votre inscription est enregistrée
            </h1>
            <p className="mt-2 text-sm text-gray-600">
              Merci {fields.firstName.trim()}&nbsp;! Les informations de
              connexion seront envoyées à{' '}
              <strong className="text-gray-850">{fields.email.trim()}</strong>.
            </p>
            <ul className="mt-6 flex flex-col gap-2 text-left">
              {selectedSessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center gap-3 rounded-md border border-gray-100 bg-gray-025 p-2.5"
                >
                  <DateTile session={s} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs font-medium text-gray-550">
                      {s.dateLabel} · {s.time}
                    </span>
                    <span className="text-sm font-medium text-gray-850">
                      {s.title}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <Button className="mt-6" href="/" fullWidth>
              Retour à l&apos;accueil
            </Button>
          </div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout title="Webinaires">
      {/* Two columns on desktop only (lg); a single column below, tablet included */}
      <div className="mx-auto grid w-full max-w-[1040px] flex-1 gap-6 px-4 py-8 md:py-12 lg:grid-cols-[minmax(0,1fr)_480px] lg:gap-12 lg:py-16">
        <section className="mx-auto max-w-[560px] text-center lg:mx-0 lg:max-w-none lg:pt-4 lg:text-left">
          <span className="inline-flex items-center rounded-full bg-brand-100 px-3 py-1 text-xs font-medium text-brand-650">
            Webinaires · En ligne et gratuits
          </span>
          <h1 className="mt-3 text-[24px] font-bold leading-[32px] text-gray-850 sm:text-[28px] sm:leading-[36px] lg:mt-4 lg:text-[36px] lg:leading-[44px]">
            Découvrez LaSuite en direct
          </h1>
          <p className="mt-2 text-sm text-gray-600 sm:mt-3 sm:text-base lg:mt-4">
            Que vous soyez un agent souhaitant explorer les outils de LaSuite ou
            un responsable chargé d&apos;équiper vos équipes, nos webinaires
            thématiques sont faits pour vous.
          </p>
          <ul className="mt-6 hidden flex-col gap-3 text-sm text-gray-700 lg:flex">
            {[
              'Une session par produit ou thématique, animée par nos équipes',
              'Des démonstrations en temps réel',
              'Un temps dédié à vos questions',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-550">
                  <CheckIcon />
                </span>
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden lg:block">
            <Image src={WelcomeLaSuite} width={240} alt="" />
          </div>
        </section>

        <section
          ref={cardRef}
          aria-label="Inscription aux webinaires"
          className="mx-auto w-full max-w-[560px] scroll-mt-4 self-start rounded-lg border border-gray-100 bg-white p-4 shadow-[0_2px_12px_rgba(34,38,49,0.06)] md:p-6 lg:mx-0 lg:max-w-none"
        >
          {availableSessions === null ? (
            <p className="text-sm text-gray-600">
              Les inscriptions sont momentanément indisponibles. Réessayez dans
              quelques minutes ou écrivez-nous à{' '}
              <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          ) : availableSessions.length === 0 ? (
            <div>
              <p className="text-sm text-gray-600">
                Aucune session n&apos;est programmée pour le moment.
                Abonnez-vous à l&apos;infolettre LaSuite pour être prévenu des
                prochaines dates.
              </p>
              <Button className="mt-4" href={NEWSLETTER_PAGE} fullWidth>
                S&apos;abonner à l&apos;infolettre
              </Button>
            </div>
          ) : (
            <form noValidate onSubmit={onSubmit}>
              <StepIndicator step={step} />
              <h2
                ref={stepTitleRef}
                tabIndex={-1}
                className="text-[18px] font-bold text-gray-850 outline-none sm:text-[20px]"
              >
                {step === 1 ? 'Choisissez vos sessions' : 'Vos informations'}
              </h2>

              {status === 'error' && errorCode && (
                <div
                  role="alert"
                  className="mt-4 rounded border border-[#ce0500] bg-[#fff4f3] p-3 text-sm text-[#ce0500]"
                >
                  {ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.unavailable}
                </div>
              )}

              {step === 1 ? (
                <>
                  <fieldset
                    className="mt-3"
                    aria-describedby={
                      errors.sessions ? sessionsErrorId : undefined
                    }
                  >
                    <legend className="sr-only">
                      Sessions de webinaires à venir
                    </legend>
                    <p className="mb-3 text-xs text-gray-600 sm:text-sm">
                      Une ou plusieurs, au choix. Déjà inscrit à une autre
                      session&nbsp;? Cette inscription s&apos;y ajoute sans rien
                      annuler.
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {availableSessions.map((session) => (
                        <SessionOption
                          key={session.id}
                          session={session}
                          checked={selected.includes(session.id)}
                          onToggle={() => toggleSession(session.id)}
                        />
                      ))}
                    </div>
                    {errors.sessions && (
                      <p
                        id={sessionsErrorId}
                        className="m-0 mt-1.5 text-xs text-[#ce0500]"
                      >
                        {errors.sessions}
                      </p>
                    )}
                  </fieldset>

                  <Button className="mt-5" type="submit" fullWidth>
                    {selected.length
                      ? `Continuer · ${sessionsLabel(selected.length)}`
                      : 'Continuer'}
                  </Button>
                </>
              ) : (
                <>
                  {/* Reminder of the chosen sessions, editable */}
                  <div className="mt-3 rounded-md border border-gray-100 bg-gray-025 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-gray-550">
                        {sessionsLabel(selectedSessions.length)}
                      </p>
                      <button
                        type="button"
                        onClick={backToSessions}
                        className="text-xs font-medium text-brand-550 underline underline-offset-2 hover:no-underline"
                      >
                        Modifier
                      </button>
                    </div>
                    <ul className="mt-1.5 flex flex-col gap-1 text-sm text-gray-850">
                      {selectedSessions.map((s) => (
                        <li key={s.id} className="flex gap-2">
                          <span className="shrink-0 font-medium tabular-nums">
                            {s.day} {s.month.replace('.', '')} · {s.time}
                          </span>
                          <span className="min-w-0 text-gray-600">
                            {s.title}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <fieldset className="mt-5 flex flex-col gap-4">
                    <legend className="sr-only">Vos informations</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <SupportField
                        id="webinaires-firstName"
                        label="Prénom"
                        autoComplete="given-name"
                        value={fields.firstName}
                        onChange={setField('firstName')}
                        error={errors.firstName}
                        required
                      />
                      <SupportField
                        id="webinaires-lastName"
                        label="Nom"
                        autoComplete="family-name"
                        value={fields.lastName}
                        onChange={setField('lastName')}
                        error={errors.lastName}
                        required
                      />
                    </div>
                    <SupportField
                      id="webinaires-jobTitle"
                      label="Fonction dans votre organisation"
                      autoComplete="organization-title"
                      value={fields.jobTitle}
                      onChange={setField('jobTitle')}
                      error={errors.jobTitle}
                      required
                    />
                    <div>
                      <SupportField
                        id="webinaires-email"
                        label="Adresse e-mail professionnelle"
                        type="email"
                        autoComplete="email"
                        value={fields.email}
                        onChange={setField('email')}
                        error={errors.email}
                        required
                      />
                      {!errors.email && (
                        <p className="mt-1.5 text-xs text-gray-550">
                          Exemple : prenom.nom@ministere.gouv.fr
                        </p>
                      )}
                    </div>
                  </fieldset>

                  <div className="mt-5">
                    <label className="flex cursor-pointer items-start gap-3 rounded focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-550">
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={consent}
                        data-consent
                        onChange={(e) => {
                          setConsent(e.target.checked)
                          if (errors.consent)
                            setErrors((prev) => ({
                              ...prev,
                              consent: undefined,
                            }))
                        }}
                        aria-invalid={!!errors.consent}
                        aria-describedby={
                          errors.consent ? consentErrorId : undefined
                        }
                      />
                      <span className="mt-0.5">
                        <Checkbox checked={consent} />
                      </span>
                      <span className="text-sm text-gray-700">
                        J&apos;accepte de recevoir les communications de LaSuite
                      </span>
                    </label>
                    {errors.consent && (
                      <p
                        id={consentErrorId}
                        className="m-0 mt-1.5 text-xs text-[#ce0500]"
                      >
                        {errors.consent}
                      </p>
                    )}
                  </div>

                  {/* Anti-spam honeypot, hidden from humans */}
                  <input
                    ref={honeypotRef}
                    type="text"
                    name="website"
                    defaultValue=""
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden
                    className="hidden"
                  />

                  <Button className="mt-5" type="submit" fullWidth>
                    {status === 'submitting'
                      ? 'Inscription en cours…'
                      : selected.length > 1
                        ? `S'inscrire aux ${selected.length} sessions`
                        : "S'inscrire"}
                  </Button>
                  <Button
                    className="mt-2"
                    variant="tertiary_neutral"
                    onClick={backToSessions}
                    fullWidth
                  >
                    Retour aux sessions
                  </Button>
                  <p className="mt-3 text-xs text-gray-550">
                    Tous les champs sont obligatoires. Vos données sont
                    utilisées uniquement pour l&apos;organisation des webinaires
                    et l&apos;envoi des communications LaSuite. Vous pouvez vous
                    désinscrire à tout moment.
                  </p>
                </>
              )}
            </form>
          )}
        </section>
      </div>
    </Layout>
  )
}
