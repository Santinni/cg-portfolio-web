import { APIError, type CollectionConfig } from 'payload'
import { adminsOnly } from '../access/editorial'
import { PROFILE_WRITE } from '../lib/professional-profile/internal'

/** Saves are routed through commands so every channel uses the same edit-token check. */
export const ProfessionalProfiles: CollectionConfig = {
	slug: 'professional-profiles',
	labels: { singular: 'Professional profile', plural: 'Professional profiles' },
	admin: { group: 'Professional profile', useAsTitle: 'title', hidden: true },
	access: {
		read: adminsOnly,
		readVersions: adminsOnly,
		create: () => false,
		update: () => false,
		delete: () => false,
	},
	versions: { drafts: true, maxPerDoc: 30 },
	fields: [
		{ name: 'id', type: 'text', required: true },
		{ name: 'title', type: 'text', required: true },
		{ name: 'editToken', type: 'text', required: true },
		{ name: 'content', type: 'json', required: true },
	],
	hooks: {
		beforeChange: [
			({ data, req }) => {
				if (req.context.profileWrite !== PROFILE_WRITE)
					throw new APIError('Use profile commands', 403)
				if (data._status === 'published') throw new APIError('Use publication review', 403)
				return data
			},
		],
		beforeDelete: [
			() => {
				throw new APIError('Profile deletion is disabled', 403)
			},
		],
	},
}
