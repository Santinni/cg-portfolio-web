import { render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import csMessages from '../../../messages/cs.json'
import enMessages from '../../../messages/en.json'
import { contact } from '@/content/site'
import { createSeedProfile } from '@/lib/professional-profile/seed'
import { createSnapshot } from '@/lib/professional-profile/schema'
import { toPublicProfile } from '@/lib/professional-profile/projection'

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ connection: vi.fn() }))
vi.mock('next-intl/server', () => ({
	getMessages: async () => (await import('./site-footer.test-locale')).messages,
}))

vi.mock('@/i18n/navigation', () => ({
	Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
		<a href={href} {...rest}>
			{children}
		</a>
	),
}))

const catalogs = [
	['en', enMessages],
	['cs', csMessages],
] as const

describe('SiteFooter', () => {
	it.each(catalogs)('renders the %s footer contract', async (locale, messages) => {
		const localeModule = await import('./site-footer.test-locale')
		localeModule.setMessages(messages)
		const { SiteFooter } = await import('@/app/(frontend)/components/layout/SiteFooter')
		const publication = {
			profile: toPublicProfile(
				createSnapshot(createSeedProfile(), {
					sourceId: 'fixture',
					rendererHash: '0'.repeat(64),
					issuedAt: '2026-11-09T00:00:00Z',
				}),
			),
			releaseKey: 'release-test',
			generation: 2,
			mode: 'cms' as const,
		}
		const element = await SiteFooter({ locale, publication })
		render(
			<NextIntlClientProvider locale={locale} messages={messages}>
				{element}
			</NextIntlClientProvider>,
		)

		const footer = screen.getByRole('contentinfo')
		expect(footer).toHaveAttribute('data-profile-release', 'release-test')
		expect(within(footer).getAllByRole('heading', { level: 2 })).toHaveLength(2)
		expect(within(footer).getByText(messages.home.hero.identity.name)).toBeInTheDocument()
		expect(within(footer).getByText(messages.footer.role)).toBeInTheDocument()

		const email = footer.querySelector('a[data-contact-method="email"]')
		expect(email).toHaveAttribute('href', `mailto:${contact.email}`)
		expect(email).not.toHaveAttribute('target')
		expect(footer.querySelector('a[data-contact-method="linkedin"]')).toHaveAttribute(
			'target',
			'_blank',
		)
		expect(footer.querySelector('[data-contact-method="location"]')).toBeNull()

		expect(
			within(footer).getByRole('link', { name: messages.footer.links.curriculumVitae }),
		).toHaveAttribute('href', '/curriculum-vitae')
		expect(
			within(footer).getByRole('link', { name: messages.footer.links.booking }),
		).toHaveAttribute('href', '/contact/book')
		expect(footer.querySelector('a[download]')).toBeNull()
		expect(footer.querySelectorAll('section')).toHaveLength(0)
		expect(
			within(footer).getByText(`© ${new Date().getFullYear()} ${messages.home.hero.identity.name}`),
		).toBeInTheDocument()
	})
})
