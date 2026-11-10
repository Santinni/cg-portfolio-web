import '@/app/(frontend)/styles/globals.css'

import { headers } from 'next/headers'
import { Inter } from 'next/font/google'
import { ArrowLeft } from 'lucide-react'
import { NextIntlClientProvider } from 'next-intl'

import { Container } from '@/app/(frontend)/components/layout/Container'
import { Button } from '@/app/(frontend)/components/primitives/button'
import { ThemeScript } from '@/app/(frontend)/components/theme/ThemeScript'
import skipLinkStyles from '@/app/(frontend)/components/layout/SkipLink.module.css'
import styles from '@/app/[locale]/(frontend)/not-found.module.css'
import { Eyebrow } from '@/components/site/Eyebrow'
import { publicMessages } from '@/i18n/public-messages'

import csMessages from '../../messages/cs.json'
import enMessages from '../../messages/en.json'

const inter = Inter({ subsets: ['latin', 'latin-ext'] })

/** Full-document 404 used when no route matches across the app's multiple root layouts. */
export default async function GlobalNotFound() {
	const requestHeaders = await headers()
	const locale = requestHeaders.get('X-NEXT-INTL-LOCALE') === 'cs' ? 'cs' : 'en'
	const messages = locale === 'cs' ? csMessages : enMessages

	return (
		<html lang={locale} suppressHydrationWarning data-scroll-behavior="smooth">
			<head>
				<title>{`${messages.errors.notFound.eyebrow} | Codeguy`}</title>
				<meta name="description" content={messages.errors.notFound.description} />
				<ThemeScript />
			</head>
			<body className={inter.className}>
				<NextIntlClientProvider locale={locale} messages={publicMessages(messages)}>
					<a className={skipLinkStyles.skipLink} href="#main-content">
						{messages.accessibility.skipToMain}
					</a>
					<main id="main-content" tabIndex={-1}>
						<section className={styles.section} aria-labelledby="global-not-found-heading">
							<Container className={styles.content}>
								<Eyebrow>{messages.errors.notFound.eyebrow}</Eyebrow>
								<h1 id="global-not-found-heading" className={styles.title}>
									{messages.errors.notFound.title}
								</h1>
								<p className={styles.message}>{messages.errors.notFound.description}</p>
								<Button renders="link" href="/" variant="primary">
									<ArrowLeft className={styles.icon} aria-hidden="true" />
									{messages.errors.notFound.returnHome}
								</Button>
							</Container>
						</section>
					</main>
				</NextIntlClientProvider>
			</body>
		</html>
	)
}
