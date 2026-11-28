import type { ServerProps } from 'payload'
import Link from 'next/link'
import { asEditorialUser, isAdmin } from '@/lib/auth/roles'
import en from '../../../../messages/en.json'
import cs from '../../../../messages/cs.json'

export default function ProfessionalProfileNavLink({ user, i18n }: ServerProps) {
	if (!isAdmin(asEditorialUser(user))) return null
	const messages = i18n.language === 'cs' ? cs : en
	return <Link href="/admin/professional-profile">{messages.professionalProfileAdmin.title}</Link>
}
