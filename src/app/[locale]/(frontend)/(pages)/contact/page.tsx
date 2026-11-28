import {
	withProfessionalMetadata,
	getProfessionalTranslations,
} from '@/lib/professional-profile/messages'
import { PublicPage } from '@/app/(frontend)/components/layout/PublicPage'
import type { Metadata } from 'next'
import type { Locale } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'

import { Container } from '@/app/(frontend)/components/layout/Container'
import { BookingCta } from '@/components/booking/BookingCta'
import { ContactLink } from '@/components/site/ContactLink'
import { Eyebrow } from '@/components/site/Eyebrow'
import { PageIntro } from '@/components/site/PageIntro'
import { Section } from '@/components/site/Section'
import { profileContactMethods } from '@/lib/professional-profile/contact'
import { getPublicProfile } from '@/lib/professional-profile/reader'
import { createLocalizedMetadata } from '@/i18n/metadata'

import styles from './page.module.css'

interface ContactPageProps {
	params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: ContactPageProps): Promise<Metadata> {
	const { locale } = await params
	const t = await getProfessionalTranslations({ locale, namespace: 'contact.metadata' })

	return withProfessionalMetadata(
		locale,
		createLocalizedMetadata({
			locale,
			pathname: '/contact',
			title: t('title'),
			description: t('description'),
		}),
	)
}

export default async function ContactPage({ params }: ContactPageProps) {
	const { locale } = await params
	setRequestLocale(locale)
	const publication = await getPublicProfile()
	const contactMethods = profileContactMethods(publication.profile)
	const t = await getProfessionalTranslations({ locale, namespace: 'contact', publication })

	return (
		<PublicPage locale={locale} publication={publication}>
			<>
				<PageIntro
					eyebrow={t('hero.eyebrow')}
					title={t('hero.title')}
					intro={t('hero.intro')}
					secondary={t('hero.availability')}
				/>

				<Section aria-labelledby="contact-methods-heading" tone="raised">
					<Container className={styles.layout}>
						<div className={styles.sectionHeading}>
							<Eyebrow>{t('methods.eyebrow')}</Eyebrow>
							<h2 id="contact-methods-heading" className={styles.heading}>
								{t('methods.title')}
							</h2>
						</div>
						<div className={styles.methods}>
							{contactMethods.map((method) => (
								<ContactLink
									method={{
										...method,
										label: t(`methods.${method.key}.label`),
										value: method.key === 'location' ? t('methods.location.value') : method.value,
									}}
									key={method.key}
								/>
							))}
						</div>
					</Container>
				</Section>

				<BookingCta source="contact" />

				<Section aria-labelledby="contact-expectations-heading" tone="page">
					<Container className={styles.expectations}>
						<Eyebrow>{t('expectations.eyebrow')}</Eyebrow>
						<h2 id="contact-expectations-heading" className={styles.heading}>
							{t('expectations.title')}
						</h2>
						<p>{t('expectations.body')}</p>
					</Container>
				</Section>
			</>
		</PublicPage>
	)
}
