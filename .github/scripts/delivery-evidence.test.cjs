const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const { validateDelivery } = require('./delivery-evidence.cjs')

const head = 'a'.repeat(40)
const body = `## Requirement
COD-75 describes intake rules.
## Change
Give delivery evidence one place.
## Verification
Validator tests passed locally.
## Review
Independent AI review found no blocker.
Reviewed commit: ${head}`

test('accepts evidence and exact reviewed head', () => {
  assert.deepEqual(validateDelivery({ body: body.replaceAll('\n', '\r\n'), head }), [])
})

test('a blank template is not evidence', () => {
  const template = readFileSync(join(__dirname, '../pull_request_template.md'), 'utf8')
  assert.equal(validateDelivery({ body: template, head }).length, 5)
})

test('a new commit invalidates previously recorded review', () => {
  assert.match(validateDelivery({ body, head: 'b'.repeat(40) }).join(), /current PR head/)
})

test('a hash without review is insufficient', () => {
  assert.match(validateDelivery({ body: body.replace('Independent AI review found no blocker.', '<!-- reviewer here -->'), head }).join(), /Review section/)
})

test('placeholder text and duplicate sections cannot stand in for evidence', () => {
  const errors = validateDelivery({
    body: body.replace('Validator tests passed locally.', '- [x] TODO: later')
      + '\n## Requirement\nMore text',
    head,
  })
  assert.match(errors.join(), /Verification section/)
  assert.match(errors.join(), /Duplicate section/)
})

test('ignores headings inside examples', () => {
  const withExample = body.replace('## Review', '~~~md\n## Requirement\n~~~\n## Review')
  assert.deepEqual(validateDelivery({ body: withExample, head }), [])
})
