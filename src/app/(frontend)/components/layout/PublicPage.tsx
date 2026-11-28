import type { ReactNode } from 'react'
import { SiteFooter } from './SiteFooter'
import { getPublicProfile, type PublicProfilePublication } from '@/lib/professional-profile/reader'
import type { ProfileLocale } from '@/lib/professional-profile/schema'

/** The leaf owns main/footer together, including on client navigation and Back. */
export async function PublicPage({
	children,
	locale,
	publication,
}: {
	children: ReactNode
	locale: ProfileLocale
	publication?: PublicProfilePublication
}) {
	const selected = publication ?? (await getPublicProfile())
	return (
		<>
			<main
				id="main-content"
				tabIndex={-1}
				data-profile-release={selected.releaseKey ?? 'legacy'}
				data-profile-generation={selected.generation}
			>
				{children}
			</main>
			<SiteFooter locale={locale} publication={selected} />
		</>
	)
}
