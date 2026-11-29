import {
	EmanLogoSvg,
	EonLogoSvg,
	JobsLogoSvg,
	KontentLogoSvg,
	MndLogoSvg,
	NkpLogoSvg,
	SkypeLogoSvg,
} from '@/components/logos'

/**
 * Companies shown in the Home "Worked with" row (HP-04). Company names are brand names and
 * therefore locale-neutral, so they live here rather than in the message catalogs and are
 * used verbatim as the accessible name of each mark.
 */
export interface WorkedWithCompany {
	key: string
	name: string
	Logo: typeof NkpLogoSvg
	/** Intrinsic `viewBox` size; only the ratio is used, the rendered height comes from tokens. */
	width: number
	height: number
	/**
	 * Optical size correction (HP-04, 2026-09-23): the rendered height is the tier's base mark
	 * height times this factor, so wide wordmarks and compact symbols carry a similar amount of
	 * ink. Derived from each mark's ink area against the median mark (exponent 0.35, clamped to
	 * 0.72–1.35); re-derive when a mark is added or its file changes.
	 */
	scale: number
}

export const workedWith = [
	{
		key: 'nkp',
		name: 'Národní knihovna ČR',
		Logo: NkpLogoSvg,
		width: 204,
		height: 40,
		scale: 0.84,
	},
	{ key: 'eon', name: 'E.ON', Logo: EonLogoSvg, width: 240, height: 73.846, scale: 0.9 },
	{ key: 'mnd', name: 'MND', Logo: MndLogoSvg, width: 152.6, height: 44.1, scale: 0.81 },
	{ key: 'kontent', name: 'Kontent.ai', Logo: KontentLogoSvg, width: 555, height: 66, scale: 0.72 },
	{ key: 'skype', name: 'Skype', Logo: SkypeLogoSvg, width: 24, height: 24, scale: 1.2 },
	{ key: 'jobs', name: 'Jobs.cz', Logo: JobsLogoSvg, width: 75.834, height: 30.076, scale: 1 },
	{ key: 'eman', name: 'eMan', Logo: EmanLogoSvg, width: 78, height: 72.009, scale: 1.35 },
] as const satisfies readonly WorkedWithCompany[]
