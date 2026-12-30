# piknik <sub><sup>/pik·nik/</sup></sub> _verb_

[![CI](https://github.com/hydrate-id/peeknik/actions/workflows/ci.yml/badge.svg)](https://github.com/hydrate-id/peeknik/actions/workflows/ci.yml)
[![Sync laravolt](https://github.com/hydrate-id/peeknik/actions/workflows/sync-laravolt.yml/badge.svg)](https://github.com/hydrate-id/peeknik/actions/workflows/sync-laravolt.yml)
[![npm](https://img.shields.io/npm/v/peeknik.svg)](https://www.npmjs.com/package/peeknik)

Peeknik can be read as "piknik" in Indonesian,
which means traveling somewhere outside the city to
hav fun with food and so on.

Peeknik in English can mean to peek, and NIK is
Nomor Induk Kependudukan, or National Identity Card
Number.

It validates and parses a **NIK** and a **KK** (Kartu Keluarga) number:

- Checks the whole number: 16 digits, a birth date that exists, a serial that is not `0000`, and a
  province, city and district (kecamatan) that exist.
- Accepts numbers issued **before a region was split or moved**. A NIK never changes, so a KTP from
  Kabupaten Merauke issued before 2022 still starts with `9101`, although Merauke is `9301` now.
- Region data from [laravolt/indonesia](https://github.com/laravolt/indonesia), rebuilt every week
  and released automatically.
- No runtime dependencies, no network, no database. Node.js 18 or newer.

# Install

```bash
npm i peeknik
```

# Usage

```typescript
// const peeknik = require('peeknik')
import peeknik from 'peeknik'

// just a random sample!
const data = peeknik('3327081203970040')
// {
//   "valid": true,
//   "errors": [],
//   "province": "JAWA TENGAH",
//   "region": "KABUPATEN PEMALANG",
//   "district": "PEMALANG",
//   "gender": "M",
//   "dob": "1997-03-12", // WIB calendar date (GMT+7)
//   "age": { "years": 29, "months": 9, "days": 18 },
//   "nextBirthday": { "months": 2, "days": 12 },
//   "unique": "0040",
//   "formatted": "3327-0812-0397-0040",
//   "postalCode": "...",
//   "postalCodes": ["..."],
//   "detail": { "province": {...}, "region": {...}, "district": {...} }
// }
```

Pass the number as a string. A JavaScript number above `Number.MAX_SAFE_INTEGER` loses digits, so
peeknik rejects it.

## Check user input

```typescript
peeknik.isValid('3327081203970040') // true
peeknik.errors('3327083203970000') // ['birth_date', 'serial']
peeknik.messages.serial // 'The serial number cannot be 0000.'
```

| Error         | Meaning                                |
| ------------- | -------------------------------------- |
| `not_numeric` | Something other than digits            |
| `length`      | Not 16 digits                          |
| `province`    | Digits 1–2 are no province             |
| `city`        | Digits 1–4 are no city (region)        |
| `district`    | Digits 1–6 are no district (kecamatan) |
| `birth_date`  | Digits 7–12 are no real date           |
| `serial`      | Digits 13–16 are `0000`                |

An invalid result has `valid: false`, the `errors`, empty `postalCodes` and `null` elsewhere. Only
the first unknown region level is reported.

The two-digit year takes the latest century that does not put the birth date after today. Pass
`{ today: new Date(...) }` to read a number as of another day.

## Numbers from before a region change

```typescript
peeknik('9101011501900001').detail?.region
// {
//   code: '9101',
//   name: 'KABUPATEN MERAUKE',
//   retired: true,          // laravolt dropped this code
//   retiredAfter: 'v0.36',  // the last laravolt release that had it
//   replacedBy: '9301'
// }
```

A retired district has no postal codes; look them up on its successor.

## KK

```typescript
peeknik.kk('3327081203970040') // { valid: true, province: 'JAWA TENGAH', ... }
```

A KK is checked on its format and region only, because older family cards do not always hold a date
in digits 7–12.

## Test numbers

```typescript
peeknik.generate()
peeknik.generate({ code: '3327', gender: 'F', dob: '1999-01-25' })
peeknik.generateKk({ code: '32' })
```

`code` is a province, city or district code. Generated numbers are random and may belong to a real
person, so keep them out of anything public.

## Regions

```typescript
peeknik.regions.find('3327') // { code: '3327', name: 'KABUPATEN PEMALANG', ... }
peeknik.regions.postalCodes('332708')
peeknik.regions.districtCodes('3327')
peeknik.regions.source() // { repository, tag, commit, history }

// consulted only for codes the bundled data does not know
peeknik.regions.extend({ name: (code) => myRegions.get(code) ?? null })
```

## What a valid number means

It says the number can exist. It cannot say the number was issued, or that it belongs to the person
typing it. Only Dukcapil can confirm that.

# Region data

`src/regions.json` is generated from laravolt's CSV files, never edited by hand.

- Current regions come from the newest laravolt release.
- Codes that any older release had (v0.30 onwards) stay valid as retired codes.
- A code reused for another district reads as the district that holds it now.
- A build never drops a code the previous one knew.

The [Sync laravolt](.github/workflows/sync-laravolt.yml) workflow runs every Monday. When the data
changed, it adds the next patch version to [CHANGELOG.md](CHANGELOG.md) (the laravolt release and
how many regions are new, retired and renamed) and opens a pull request listing each of them. After
the full CI passes on it, the workflow merges it, publishes that version to npm (`v1.0.1`,
`v1.0.2`, ...) and releases it. When something fails, it opens an issue.

To build the data yourself:

```bash
git clone --filter=blob:none --no-checkout https://github.com/laravolt/indonesia.git /tmp/laravolt
node scripts/build-regions.mjs --laravolt=/tmp/laravolt          # newest tag
node scripts/build-regions.mjs --laravolt=/tmp/laravolt --check  # verify the committed file
```

# Upgrading from 0.x

- A birth date that does not exist and serial `0000` are now invalid.
- Region names follow laravolt (`KAB. PEMALANG` is now `KABUPATEN PEMALANG`).
- A numeric input above `Number.MAX_SAFE_INTEGER` is invalid; pass a string.
- The result has more fields, including `errors`.

# License

Code licensed under [Apache 2.0 License](./LICENSE). Region data ©
[laravolt/indonesia](https://github.com/laravolt/indonesia) contributors (MIT), from Kemendagri
publications.
