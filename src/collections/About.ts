import { APIError, type CollectionConfig } from 'payload'
import { adminsOnly } from '../access/editorial'

/** Preserved legacy records and media references; professional content has its own model. */
export const About: CollectionConfig = {
	slug: 'about',
	labels: { singular: 'Legacy About', plural: 'Legacy About' },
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
			name: 'content',
			admin: { readOnly: true },
			type: 'richText',
			required: true,
		},
		{
			name: 'image',
			admin: { readOnly: true },
			type: 'upload',
			relationTo: 'media',
			required: false,
		},
	],
}
