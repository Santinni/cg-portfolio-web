import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const required = ['Requirement', 'Change', 'Verification', 'Review']

export function validateDelivery({ body, head }) {
  const visible = (body ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  const sections = new Map()
  const errors = []
  let current
  let fence
  for (const line of visible.split(/\r?\n/)) {
    const delimiter = /^ {0,3}([`]{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (delimiter && delimiter[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2].trim()) {
        fence = undefined
      }
      continue
    }
    if (delimiter) {
      fence = delimiter[1]
      continue
    }
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading) {
      current = heading[1]
      if (sections.has(current) && required.includes(current)) {
        errors.push(`Duplicate section: ${current}`)
      }
      sections.set(current, [])
    } else if (current) {
      sections.get(current).push(line)
    }
  }

  for (const name of required) {
    const lines = (sections.get(name) ?? [])
      .map((line) => line.trim().replace(/^[-*+]\s+(?:\[[ x]\]\s*)?/i, ''))
      .filter((line) => !/^Reviewed commit:/i.test(line))
    const placeholder = /^(?:todo|tbd|n\/a|none|pending|ok)(?:\s*[.!:]|$)/i
    if (!lines.some((line) => /[\p{L}\p{N}]/u.test(line) && !placeholder.test(line))) {
      errors.push(`Fill in the ${name} section.`)
    }
  }

  const commits = (sections.get('Review') ?? [])
    .map((line) => /^Reviewed commit:\s*([a-f0-9]{40})\s*$/i.exec(line.trim()))
    .filter(Boolean)
  if (commits.length !== 1 || commits[0][1].toLowerCase() !== head?.toLowerCase()) {
    errors.push('Review must include one Reviewed commit: <full current PR head SHA>.')
  }
  return errors
}

export function validateCurrentDelivery(pr, expectedHead) {
  if (pr.head?.sha !== expectedHead || !/^[a-f0-9]{40}$/i.test(expectedHead ?? '')) {
    return ['The pull request head has changed; check the newest run.']
  }
  if (pr.draft === true) return []
  return validateDelivery({ body: pr.body, head: pr.head.sha })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { pull_request: eventPr } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const currentPr = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  const errors = validateCurrentDelivery(currentPr, eventPr.head.sha)
  for (const error of errors) console.error(error)
  if (errors.length) process.exitCode = 1
}
