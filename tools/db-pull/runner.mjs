import { createRequire } from 'node:module'
import nodeModule from 'node:module'
import { pathToFileURL } from 'node:url'

const requireFromPayload = createRequire(import.meta.resolve('payload'))
// Match the Payload CLI's workaround for tsx on current Node 24 without its dotenv loader.
if (typeof nodeModule.registerHooks === 'function') nodeModule.registerHooks = undefined
const { tsImport } = await import(pathToFileURL(requireFromPayload.resolve('tsx/esm/api')).href)
await tsImport('./import.ts', import.meta.url)
