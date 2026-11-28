module.exports = {
	runtimeConfig: false,
	prettierConfig: { semi: true, endOfLine: 'lf', singleQuote: false },
	typescript: true,
	jsxRuntime: 'automatic',
	// Keep the exact paths and optical geometry of approved brand artwork.
	svgo: false,
	svgProps: { 'aria-hidden': 'true', focusable: 'false' },
}
