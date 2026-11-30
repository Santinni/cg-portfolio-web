import { tsImport } from 'tsx/esm/api'

// Match the Payload CLI's ESM loader without sourcing its environment loader.
await tsImport('./import.ts', import.meta.url)
