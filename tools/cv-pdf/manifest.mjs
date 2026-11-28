#!/usr/bin/env node
import { getRendererManifest } from './engine.mjs'

// Build/health tooling may package this public compatibility identity without content.
console.log(JSON.stringify(await getRendererManifest(), null, 2))
