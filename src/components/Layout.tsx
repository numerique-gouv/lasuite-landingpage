import Head from 'next/head'
import { NavBar } from '@/components/NavBar'
import { Footer } from '@/components/Footer'
import { TITLE_SITE } from '@/constant'
import { MetaHeader } from '@/components/MetaHeader'
import React from 'react'
import { useTranslations } from '@/locales/useTranslations'
import { StatusBanner } from '@/components/content-blocks/StatusBanner'
import { MAIN_CONTENT_ID, SkipLinks } from '@/components/SkipLinks'
import type { EntrySchema as StatusBannerEntry } from '@/cms/collections/status-banner'

export const Layout: React.FC<{
  children: React.ReactNode
  background?: 'gray'
  logo?: React.ReactNode
  loginUrl?: string
  /**
   * Text to use as page <title>. It should represent what the current page is about.
   * The website name is appended to the title automatically.
   */
  title: string
  /**
   * CMS status banner data, see `getStatusBannerStaticProps`
   */
  statusBanner?: StatusBannerEntry | null
}> = ({ title, background, logo, loginUrl, statusBanner, ...props }) => {
  const isHomepage = title === TITLE_SITE
  const pageTitle = isHomepage ? title : `${title} - ${TITLE_SITE}`
  const t = useTranslations()
  const backgroundStyle = isHomepage
    ? {
        background:
          'radial-gradient(53.29% 4.5% at 63.77% -0.29%, rgba(62, 93, 231, 0.08) 0%, rgba(62, 93, 231, 0.00) 100%), var(--Background-Surface-Primary, #FFF)',
      }
    : background === 'gray'
      ? { backgroundColor: 'var(--white-1)' }
      : { backgroundColor: 'white' }

  return (
    <div
      className="min-h-screen flex flex-col text-body"
      style={backgroundStyle}
    >
      <Head>
        <title>{pageTitle}</title>
        <meta
          key="ogtitle"
          property="og:title"
          content={isHomepage ? t('head.homepage_og_title') : pageTitle}
        />
        <link
          href="/favicon.ico"
          rel="icon"
          media="(prefers-color-scheme: light)"
        />
        <link
          href="/favicon-dark.ico"
          rel="icon"
          media="(prefers-color-scheme: dark)"
        />
      </Head>
      <MetaHeader
        description={
          isHomepage
            ? t('head.meta_desc')
            : `${pageTitle} - ${t('head.tagline')}`
        }
      />
      <SkipLinks />
      {statusBanner && <StatusBanner {...statusBanner} />}
      <NavBar
        logo={logo}
        loginUrl={loginUrl}
        translation={title == TITLE_SITE}
      />
      <main {...props} id={MAIN_CONTENT_ID} tabIndex={-1}>
        {props.children}
      </main>
      <Footer supportChannel={isHomepage ? 'lasuite' : undefined} />
    </div>
  )
}
