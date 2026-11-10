import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { BookingCta } from '@/components/booking/BookingCta'
import en from '../../../messages/en.json'

vi.mock('@/i18n/navigation', () => ({
	Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
		<a href={href} {...props}>
			{children}
		</a>
	),
}))

describe('inline CV booking entry', () => {
	it('reuses the source action without introducing a section or a second heading', () => {
		const { container } = render(
			<NextIntlClientProvider locale="en" messages={en}>
				<BookingCta source="curriculumVitae" variant="inline" />
			</NextIntlClientProvider>,
		)
		expect(
			screen.getByRole('link', { name: en.booking.entryPoints.curriculumVitae.action }),
		).toHaveAttribute('href', '/contact/book')
		expect(container.querySelector('section')).toBeNull()
		expect(container.querySelector('h2')).toBeNull()
	})
})
