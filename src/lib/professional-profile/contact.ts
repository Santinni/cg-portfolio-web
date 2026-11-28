import type { ContactMethod } from '@/content/contact'
import type { PublicProfile } from './projection'

/** Public contact primitives accept destinations only from this page's pinned DTO. */
export function profileContactMethods(profile: PublicProfile): readonly ContactMethod[] {
	const contact = profile.facts.contact
	const handle = (href: string) => new URL(href).pathname.split('/').filter(Boolean).at(-1) ?? ''
	return [
		{ key: 'email', value: contact.email, href: `mailto:${contact.email}` },
		{ key: 'location', value: '' },
		{ key: 'linkedin', value: handle(contact.linkedin), href: contact.linkedin, external: true },
		{ key: 'github', value: handle(contact.github), href: contact.github, external: true },
	]
}
