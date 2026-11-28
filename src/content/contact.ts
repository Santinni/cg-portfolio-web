import { contact } from './site'

export interface ContactMethod {
	key: 'email' | 'location' | 'linkedin' | 'github'
	value: string
	href?: string
	external?: boolean
}

/**
 * Legacy seed/component-test fixture. Live public routes derive their destinations
 * from the pinned DTO through profileContactMethods; labels remain translated.
 */
export const contactMethods: readonly ContactMethod[] = [
	{
		key: 'email',
		value: contact.email,
		href: `mailto:${contact.email}`,
	},
	{
		key: 'location',
		value: '',
	},
	{
		key: 'linkedin',
		value: 'karelkutchan',
		href: contact.linkedin,
		external: true,
	},
	{
		key: 'github',
		value: 'Santinni',
		href: contact.github,
		external: true,
	},
] as const
