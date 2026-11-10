import { APIError, type CollectionConfig } from 'payload'
import { adminsOnly } from '../access/editorial'

/** Historical contact data is retained for admin inspection, never public projection. */
export const Contact: CollectionConfig = {
	slug: 'contact',
	labels: { singular: 'Legacy Contact', plural: 'Legacy Contacts' },
	admin: {
		useAsTitle: 'title',
		group: 'Legacy',
		description: 'Archived content. Edit the professional profile to prepare a new publication.',
	},
	access: {
		read: adminsOnly,
		create: () => false,
		update: () => false,
		delete: () => false,
	},
	hooks: {
		beforeChange: [
			() => {
				throw new APIError('Legacy records are read-only', 403)
			},
		],
		beforeDelete: [
			() => {
				throw new APIError('Legacy records are preserved', 403)
			},
		],
	},
	fields: [
		{
			name: 'title',
			admin: { readOnly: true },
			type: 'text',
			required: true,
			minLength: 3,
			maxLength: 100,
		},
		{
			name: 'description',
			admin: { readOnly: true },
			type: 'textarea',
			required: true,
			maxLength: 500,
		},
		{
			name: 'email',
			admin: { readOnly: true },
			type: 'email',
			required: true,
		},
		{
			name: 'phone',
			admin: { readOnly: true },
			type: 'text',
			required: false,
			validate: (value: string | null | undefined) => {
				if (value && !/^\+?[0-9\s\-()]{6,20}$/.test(value)) {
					return 'Please enter a valid phone number'
				}
				return true
			},
		},
		{
			name: 'linkedin',
			admin: { readOnly: true },
			type: 'text',
			required: false,
			validate: (value: string | null | undefined) => {
				if (value && !/^https?:\/\/(www\.)?linkedin\.com\/.+/.test(value)) {
					return 'Please enter a valid LinkedIn URL'
				}
				return true
			},
		},
		{
			name: 'github',
			admin: { readOnly: true },
			type: 'text',
			required: false,
			validate: (value: string | null | undefined) => {
				if (value && !/^https?:\/\/(www\.)?github\.com\/.+/.test(value)) {
					return 'Please enter a valid GitHub URL'
				}
				return true
			},
		},
	],
}
