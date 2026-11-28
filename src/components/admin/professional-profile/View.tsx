import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { notFound } from 'next/navigation'
import { asEditorialUser, isAdmin } from '@/lib/auth/roles'
import en from '../../../../messages/en.json'
import cs from '../../../../messages/cs.json'
import ProfessionalProfileClient from './Client'

export default function ProfessionalProfileView({
	initPageResult,
	params,
	searchParams,
	user,
}: AdminViewServerProps) {
	// Authorize before rendering any profile UI or serializing profile information.
	if (!isAdmin(asEditorialUser(initPageResult.req.user))) notFound()
	return (
		<DefaultTemplate
			i18n={initPageResult.req.i18n}
			locale={initPageResult.locale}
			params={params}
			payload={initPageResult.req.payload}
			permissions={initPageResult.permissions}
			searchParams={searchParams}
			user={user}
			visibleEntities={initPageResult.visibleEntities}
		>
			<Gutter>
				<ProfessionalProfileClient
					initialLocale={initPageResult.req.i18n.language === 'cs' ? 'cs' : 'en'}
					messages={{ en: en.professionalProfileAdmin, cs: cs.professionalProfileAdmin }}
				/>
			</Gutter>
		</DefaultTemplate>
	)
}
