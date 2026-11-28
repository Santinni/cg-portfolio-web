import type { Messages } from 'next-intl'

/** Only the namespaces used by public Client Components enter their provider. */
export function publicMessages(messages: Messages) {
	return {
		navigation: messages.navigation,
		accessibility: messages.accessibility,
		errors: messages.errors,
		article: { code: messages.article.code, share: messages.article.share },
	}
}
