import { APIError, type CollectionConfig } from 'payload'
import { adminsOnly } from '../access/editorial'
import { PROFILE_WRITE } from '../lib/professional-profile/internal'

export const CvVariants: CollectionConfig = {
	slug: 'cv-variants',
	admin: { group: 'Professional profile', useAsTitle: 'title', hidden: true },
	access: { read: adminsOnly, create: () => false, update: () => false, delete: () => false },
	fields: [
		{ name: 'id', type: 'text', required: true },
		{ name: 'title', type: 'text', required: true, maxLength: 120 },
		{ name: 'editToken', type: 'text', required: true },
		{ name: 'sourceSnapshot', type: 'json', required: true },
		{ name: 'overlay', type: 'json', required: true },
	],
	hooks: {
		beforeChange: [
			({ data, req }) => {
				if (req.context.profileWrite !== PROFILE_WRITE)
					throw new APIError('Use variant commands', 403)
				return data
			},
		],
		beforeDelete: [
			() => {
				throw new APIError('Variant deletion is disabled', 403)
			},
		],
	},
}
