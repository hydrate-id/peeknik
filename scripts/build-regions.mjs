// Builds src/regions.json from a git clone of laravolt/indonesia.
//
//   node scripts/build-regions.mjs --laravolt=/path/to/indonesia [--tag=v0.46] [--check]
//       [--summary=file.md] [--changelog=file.md]
//
// The current regions come from the newest tag (or --tag). Every code that any Kemendagri-coded
// tag ever had (district codes of six digits, v0.30 onwards) is kept as a retired code, because a
// NIK never changes after its region is split or moved. Codes already in src/regions.json are
// never dropped either, so the list only grows even if laravolt rewrites its history.
//
// --check rebuilds from the tag recorded in src/regions.json and fails when the result differs
// from the committed file. It never edits the file.
//
// --summary writes the pull request text (every new, retired and renamed region); --changelog
// writes the one CHANGELOG line of the release.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const REPOSITORY = 'https://github.com/laravolt/indonesia'
const TARGET = fileURLToPath(new URL('../src/regions.json', import.meta.url))
const LEVELS = ['provinces', 'cities', 'districts']
const LENGTHS = { provinces: 2, cities: 4, districts: 6 }
const PARENTS = { cities: 'provinces', districts: 'cities' }
const MINIMUM = { provinces: 30, cities: 500, districts: 7000 }

const { values: options } = parseArgs({
  options: {
    laravolt: { type: 'string' },
    tag: { type: 'string' },
    check: { type: 'boolean' },
    summary: { type: 'string' },
    changelog: { type: 'string' },
  },
})
const laravolt = options.laravolt

if (!laravolt || !existsSync(`${laravolt}/.git`)) {
  fail(`Pass --laravolt=<path to a git clone of ${REPOSITORY}>.`)
}

const previous = existsSync(TARGET) ? JSON.parse(readFileSync(TARGET, 'utf8')) : null
// A file without a source is not one this script wrote.
const known = previous?.source ? previous : null
const tags = git(['tag', '--list', 'v*', '--sort=v:refname']).split('\n').filter(Boolean)

if (options.check && !known) {
  fail('src/regions.json has no source tag to check against.')
}

const tag = options.check ? known.source.tag : (options.tag ?? tags.at(-1))

if (!tags.includes(tag)) {
  fail(`laravolt has no tag ${tag}.`)
}

const current = snapshot(tag, true)

if (!current) {
  fail(`laravolt ${tag} does not hold Kemendagri codes.`)
}

// Every older tag with Kemendagri codes feeds the retired list; the BPS-coded ones do not.
const history = []
const retired = new Map()

for (const old of tags.slice(0, tags.indexOf(tag))) {
  const rows = snapshot(old, false)

  if (!rows) {
    continue
  }

  history.push(old)

  for (const level of LEVELS) {
    for (const [code, name] of Object.entries(rows[level])) {
      if (!current[level][code]) {
        retired.set(code, { name, until: old })
      }
    }
  }
}

// Never drop a code an earlier build knew.
if (known) {
  for (const level of LEVELS) {
    for (const [code, name] of Object.entries(known[level])) {
      if (!current[level][code] && !retired.has(code)) {
        retired.set(code, { name, until: known.source.tag })
      }
    }
  }

  for (const [code, [name, until]] of Object.entries(known.retired)) {
    if (!current[levelOf(code)][code] && !retired.has(code)) {
      retired.set(code, { name, until })
    }
  }
}

const data = {
  source: {
    repository: REPOSITORY,
    tag,
    commit: git(['rev-list', '-n', '1', tag]),
    history,
  },
  ...current,
  postalCodes: postalCodes(tag, current.districts),
  retired: {},
}

for (const code of [...retired.keys()].sort()) {
  const { name, until } = retired.get(code)
  data.retired[code] = [name, until, successor(code, name)]
}

const output = render(data)

if (options.check) {
  if (readFileSync(TARGET, 'utf8') !== output) {
    fail(
      `src/regions.json does not match laravolt ${tag}. ` +
        `Run scripts/build-regions.mjs --laravolt=<clone> --tag=${tag}.`
    )
  }

  console.log(`src/regions.json matches laravolt ${tag}.`)
  process.exit(0)
}

writeFileSync(TARGET, output)

const text = summary()
process.stdout.write(text)

if (options.summary) {
  writeFileSync(options.summary, text)
}

if (options.changelog) {
  writeFileSync(options.changelog, `${changelogLine()}\n`)
}

// The regions of one tag, or null when it is not Kemendagri-coded. With `strict`, a malformed file
// stops the build instead of skipping the tag, since a change in laravolt's layout must be seen.
function snapshot(at, strict) {
  const rows = {}

  for (const level of LEVELS) {
    const path = `resources/csv/${level}.csv`
    const content = git(['show', `${at}:${path}`], !strict)

    if (content === null) {
      return null
    }

    rows[level] = {}

    for (const [index, raw] of content.split('\n').entries()) {
      const columns = parseCsv(raw)
      const code = columns[0] ?? ''
      const name = columns[level === 'provinces' ? 1 : 2] ?? ''
      let valid = /^\d+$/.test(code) && code.length === LENGTHS[level] && name !== ''

      if (valid && level !== 'provinces') {
        valid = code.slice(0, -2) === columns[1]
      }

      if (!valid) {
        if (strict) {
          fail(`laravolt ${at} ${path} line ${index + 1} is not "code,parent,name": ${raw}`)
        }

        return null
      }

      rows[level][code] = name.replace(/\s+/g, ' ')
    }
  }

  for (const [level, parent] of Object.entries(PARENTS)) {
    for (const code of Object.keys(rows[level])) {
      if (!rows[parent][code.slice(0, LENGTHS[parent])]) {
        if (strict) {
          fail(`laravolt ${at}: ${level} code ${code} has no parent in ${parent}.`)
        }

        return null
      }
    }
  }

  for (const level of LEVELS) {
    if (strict && Object.keys(rows[level]).length < MINIMUM[level]) {
      fail(`laravolt ${at} holds too few ${level}; its layout may have changed.`)
    }
  }

  return rows
}

// The postal codes of each district, from the villages of that tag.
function postalCodes(at, districts) {
  const postal = new Map()
  const files = git(['ls-tree', '--name-only', `${at}:resources/csv/villages`], true) ?? ''

  for (const file of files.split('\n').filter(Boolean)) {
    for (const raw of git(['show', `${at}:resources/csv/villages/${file}`]).split('\n')) {
      const columns = parseCsv(raw)
      const district = columns[1]
      const code = columns[5] ?? ''

      if (districts[district] && /^\d{5}$/.test(code)) {
        if (!postal.has(district)) {
          postal.set(district, new Set())
        }

        postal.get(district).add(code)
      }
    }
  }

  return Object.fromEntries([...postal.keys()].sort().map((d) => [d, [...postal.get(d)].sort()]))
}

// The current code that took over a retired one: the same name under the same parent, or under
// the code that took over its parent. Null when there is no single match.
function successor(code, name) {
  const level = levelOf(code)

  if (level === 'provinces') {
    return null
  }

  const length = LENGTHS[level] - 2
  const parent = code.slice(0, length)
  const parents = [parent]

  if (retired.has(parent)) {
    const next = successor(parent, retired.get(parent).name)

    if (next) {
      parents.push(next)
    }
  }

  const sameName = Object.keys(data[level]).filter((candidate) => data[level][candidate] === name)
  const matches = sameName.filter((candidate) => parents.includes(candidate.slice(0, length)))

  if (matches.length === 1) {
    return matches[0]
  }

  // A city moved to a new province keeps its name; look for it anywhere.
  return level === 'cities' && sameName.length === 1 ? sameName[0] : null
}

function levelOf(code) {
  return LEVELS.find((level) => LENGTHS[level] === code.length) ?? fail(`Unexpected code ${code}.`)
}

// Pretty JSON with every list on one line, so a diff shows one region per line.
function render(value) {
  return `${JSON.stringify(value, null, 1).replace(
    /\[\n\s+([^[\]{}]*?)\n\s+\]/g,
    (_, items) => `[${items.replace(/\n\s+/g, ' ')}]`
  )}\n`
}

function summary() {
  let out = `## laravolt/indonesia ${tag}\n\n`
  out += `Source: ${REPOSITORY}/tree/${tag} (\`${data.source.commit.slice(0, 12)}\`).\n\n`
  out += '| | Now | Before |\n|---|---|---|\n'

  for (const [label, key] of [
    ['Provinces', 'provinces'],
    ['Cities', 'cities'],
    ['Districts', 'districts'],
    ['Retired codes', 'retired'],
  ]) {
    const before = known ? Object.keys(known[key]).length : '-'
    out += `| ${label} | ${Object.keys(data[key]).length} | ${before} |\n`
  }

  if (!known) {
    return out
  }

  for (const level of LEVELS) {
    const { added, removed, renamed } = changes(level)

    for (const [label, lines] of [
      ['New', added.map((c) => `- \`${c}\` ${data[level][c]}`)],
      ['Retired (kept valid)', removed.map((c) => `- \`${c}\` ${known[level][c]}`)],
      ['Renamed', renamed.map((c) => `- \`${c}\` ${known[level][c]} → ${data[level][c]}`)],
    ]) {
      if (lines.length) {
        out += `\n### ${label} ${level}\n\n${lines.join('\n')}\n`
      }
    }
  }

  return out
}

function changes(level) {
  const before = known?.[level] ?? {}
  const now = data[level]

  return {
    added: Object.keys(now).filter((code) => !before[code]),
    removed: Object.keys(before).filter((code) => !now[code]),
    renamed: Object.keys(now).filter((code) => before[code] && before[code] !== now[code]),
  }
}

// One CHANGELOG line: the laravolt release and how many regions it added, retired and renamed.
function changelogLine() {
  const total = { added: 0, removed: 0, renamed: 0 }

  for (const level of LEVELS) {
    for (const [key, codes] of Object.entries(changes(level))) {
      total[key] += codes.length
    }
  }

  const postal =
    JSON.stringify(data.postalCodes) !== JSON.stringify(known?.postalCodes)
      ? ', postal codes updated'
      : ''

  return (
    `- Region data from [laravolt/indonesia ${tag}](${REPOSITORY}/releases/tag/${tag}): ` +
    `${total.added} new, ${total.removed} retired (still valid), ${total.renamed} renamed${postal}.`
  )
}

function parseCsv(line) {
  const columns = ['']
  let quoted = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]

    if (quoted && char === '"' && line[i + 1] === '"') {
      columns[columns.length - 1] += char
      i++
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      columns.push('')
    } else {
      columns[columns.length - 1] += char
    }
  }

  return columns.map((column) => column.trim())
}

function git(args, optional = false) {
  try {
    return execFileSync('git', ['-C', laravolt, ...args], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch (error) {
    if (optional) {
      return null
    }

    return fail(`git ${args.join(' ')} failed: ${error.stderr || error.message}`)
  }
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
