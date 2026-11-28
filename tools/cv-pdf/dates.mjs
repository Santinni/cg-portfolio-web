/**
 * Dates printed in generated documents.
 *
 * Every formatter here reads the calendar in UTC, never in the timezone of the
 * machine that runs the build. A date in a letter file is a calendar day, not
 * an instant: `2026-11-06` has to print as the 6th in Los Angeles as it does in
 * Prague. The running footer names the month of issue; read in UTC, two
 * machines building at the same moment print the same month.
 */

const calendarDay = (isoDate) => {
	const [year, month, day] = isoDate.split('-').map(Number)
	return new Date(Date.UTC(year, month - 1, day))
}

/** A YYYY-MM-DD date as "November 6, 2026" / "6. listopadu 2026". */
export function formatLetterDate(isoDate, locale) {
	return new Intl.DateTimeFormat(locale, {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(calendarDay(isoDate))
}

/**
 * The month of issue for the running footer, as "November 2026" /
 * "listopad 2026". Takes the build instant (a Date) or a YYYY-MM-DD date.
 */
export function formatFooterMonth(date, locale) {
	return new Intl.DateTimeFormat(locale, {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(typeof date === 'string' ? calendarDay(date) : date)
}
