import classNames from 'classnames'
import type { ComponentPropsWithoutRef } from 'react'
import { useTranslations } from '@/locales/useTranslations'

export const MAIN_CONTENT_ID = 'contenu'
export const FOOTER_ID = 'footer'

/**
 * Skip link targets are focusable only so the skip link can move focus there.
 * They are not interactive, so they don't show a focus ring.
 */
export const SKIP_TARGET_CLASS = 'focus:outline-none'

export const MainContent = ({
  className,
  ...props
}: ComponentPropsWithoutRef<'main'>) => (
  <main
    {...props}
    id={MAIN_CONTENT_ID}
    tabIndex={-1}
    className={classNames(SKIP_TARGET_CLASS, className)}
  />
)

/**
 * DSFR skip links. First focusable region of the page so keyboard and
 * screen-reader users can jump past the header (RGAA 12.7).
 */
export const SkipLinks = ({
  includeFooter = true,
}: {
  includeFooter?: boolean
}) => {
  const t = useTranslations()
  const links = [
    { href: `#${MAIN_CONTENT_ID}`, label: t('skiplinks.content') },
    ...(includeFooter
      ? [{ href: `#${FOOTER_ID}`, label: t('skiplinks.footer') }]
      : []),
  ]

  return (
    <div className="fr-skiplinks">
      <nav
        className="fr-container"
        role="navigation"
        aria-label={t('skiplinks.label')}
      >
        <ul className="fr-skiplinks__list">
          {links.map((link) => (
            <li key={link.href}>
              <a className="fr-link" href={link.href}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
