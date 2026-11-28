'use client'

import { useTranslations } from 'next-intl'

// The profile schema and dependency manifest supply finite field names at runtime.
// Catalog-parity tests check both localized namespaces together.
export function useProfileTranslations() {
	return useTranslations('professionalProfileAdmin') as unknown as {
		(key: string, values?: Record<string, string | number>): string
		has(key: string): boolean
	}
}
