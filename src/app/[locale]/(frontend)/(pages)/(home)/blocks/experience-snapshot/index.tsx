import { getLocale } from 'next-intl/server'
import { getProfessionalTranslations } from '@/lib/professional-profile/messages'
import { Container } from '@/app/(frontend)/components/layout/Container'
import { Button } from '@/app/(frontend)/components/primitives/button'
import { Eyebrow } from '@/components/site/Eyebrow'
import { Section } from '@/components/site/Section'
import { homeLinks } from '@/content/profile'

import styles from './ExperienceSnapshot.module.css'

/** Desktop-only experience teaser; hidden on tablet/mobile per the approved layout. */
export default async function ExperienceSnapshot() {
	const t = await getProfessionalTranslations({
		locale: await getLocale(),
		namespace: 'home.experience',
	})

	return (
		<Section
			id="experience-snapshot"
			aria-labelledby="experience-snapshot-heading"
			tone="page"
			className={styles.section}
		>
			<Container id="experience-snapshot-inner" className={styles.inner}>
				<Eyebrow className={styles.eyebrow}>{t('eyebrow')}</Eyebrow>
				<h2 id="experience-snapshot-heading" className={styles.title}>
					{t('title')}
				</h2>
				<p className={styles.description}>{t('description')}</p>
				<Button
					renders="link"
					href={homeLinks.experience}
					variant="secondary"
					size="large"
					className={styles.cta}
				>
					{t('cta')}
				</Button>
			</Container>
		</Section>
	)
}
