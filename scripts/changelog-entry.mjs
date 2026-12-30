// Adds a release entry under "## [Unreleased]" in CHANGELOG.md.
//
//   node scripts/changelog-entry.mjs --version=1.0.1 --line=changelog.md [--date=2027-01-04]
//
// --line is a file holding the entry's lines (scripts/build-regions.mjs --changelog writes one).
// The entry goes under "### Changed". A version that is already in the changelog is an error, so a
// rerun cannot add it twice.

import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const CHANGELOG = new URL('../CHANGELOG.md', import.meta.url)
const ANCHOR = '## [Unreleased]\n'

const { values: options } = parseArgs({
  options: { version: { type: 'string' }, line: { type: 'string' }, date: { type: 'string' } },
})
const { version, line } = options
const date = options.date ?? new Date().toISOString().slice(0, 10)

if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  fail('Pass --version=<major.minor.patch>, without the v.')
}

if (!line) {
  fail('Pass --line=<file with the entry lines>.')
}

const lines = readFileSync(line, 'utf8').trim()
const changelog = readFileSync(CHANGELOG, 'utf8')

if (!lines) {
  fail(`${line} is empty.`)
}

if (!changelog.includes(ANCHOR)) {
  fail('CHANGELOG.md has no "## [Unreleased]" heading.')
}

if (changelog.includes(`## [${version}]`)) {
  fail(`CHANGELOG.md already has ${version}.`)
}

const entry = `${ANCHOR}\n## [${version}] - ${date}\n\n### Changed\n\n${lines}\n\n`
writeFileSync(
  CHANGELOG,
  changelog.replace(/## \[Unreleased\]\n\n?/, () => entry)
)

function fail(message) {
  console.error(message)
  process.exit(1)
}
