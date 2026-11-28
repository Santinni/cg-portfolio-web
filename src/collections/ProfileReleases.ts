import { APIError, type CollectionConfig } from 'payload'
import { adminsOnly } from '../access/editorial'
import { PROFILE_WRITE } from '../lib/professional-profile/internal'

export const ProfileReleases: CollectionConfig = {
	slug: 'profile-releases',
	admin: { group: 'Professional profile', hidden: true },
	access: { read: adminsOnly, create: () => false, update: () => false, delete: () => false },
	fields: [
		{ name: 'id', type: 'text', required: true },
		{ name: 'purpose', type: 'text', required: true },
		{ name: 'snapshot', type: 'json', required: true },
	],
	hooks: {
		beforeChange: [
			({ data, operation, req }) => {
				if (operation !== 'create' || req.context.profileWrite !== PROFILE_WRITE) {
					throw new APIError('Snapshots are immutable', 403)
				}
				return data
			},
		],
		beforeDelete: [
			() => {
				throw new APIError('Snapshots are retained', 403)
			},
		],
	},
}
