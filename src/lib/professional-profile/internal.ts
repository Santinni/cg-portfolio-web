// An unforgeable server-only capability. JSON, REST and GraphQL cannot supply it.
// Payload's singleton can be initialized by an RSC or an API bundle. Their hooks
// and commands must share the capability even when Next emits separate modules.
export const PROFILE_WRITE = Symbol.for('codeguy.professional-profile.internal-write')
