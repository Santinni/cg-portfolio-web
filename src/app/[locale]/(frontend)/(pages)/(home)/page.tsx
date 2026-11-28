import { withProfessionalMetadata } from '@/lib/professional-profile/messages'
import { PublicPage } from '@/app/(frontend)/components/layout/PublicPage'
import ExperienceSnapshot from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/experience-snapshot'
import FinalCta from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/final-cta'
import FlagshipCase from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/flagship-case'
import Hero from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/hero'
import Principles from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/principles'
import SelectedWork from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/selected-work'
import WorkedWith from '@/app/[locale]/(frontend)/(pages)/(home)/blocks/worked-with'
import type { Metadata } from 'next'
import type { Locale } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'

import { createLocalizedMetadata } from '@/i18n/metadata'
import { getProfessionalTranslations } from '@/lib/professional-profile/messages'

interface HomePageProps {
	params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
	const { locale } = await params
	const t = await getProfessionalTranslations({ locale, namespace: 'home.metadata' })

	return withProfessionalMetadata(
		locale,
		createLocalizedMetadata({
			locale,
			pathname: '/',
			title: t('title'),
			description: t('description'),
		}),
	)
}

/**
 * Home — code-owned brand sections inside the page's pinned professional chrome.
 */
export default async function HomePage({ params }: HomePageProps) {
	const { locale } = await params
	setRequestLocale(locale)

	return (
		<PublicPage locale={locale}>
			<>
				<Hero />
				<WorkedWith />
				<FlagshipCase />
				<SelectedWork />
				<Principles />
				<ExperienceSnapshot />
				<FinalCta />
			</>
		</PublicPage>
	)
}
