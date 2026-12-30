import json from './regions.json'

/** One province, city or district a number points at. */
export interface Region {
  code: string
  name: string
  /** Whether laravolt dropped this code (a region that was split, moved or renumbered). */
  retired: boolean
  /** The current code that took over a retired one, when it is known. */
  replacedBy: string | null
  /** The last laravolt release that had a retired code. */
  retiredAfter: string | null
}

/** An extra place to look a code up when the bundled data does not know it. */
export interface RegionSource {
  /** The name of the province (2 digits), city (4) or district (6) with this code, or null. */
  name(code: string): string | null | undefined
}

interface Data {
  source: { repository: string; tag: string; commit: string; history: string[] }
  provinces: Record<string, string>
  cities: Record<string, string>
  districts: Record<string, string>
  postalCodes: Record<string, string[]>
  retired: Record<string, [name: string, until: string, replacedBy: string | null]>
}

const data = json as unknown as Data
const levels: Record<number, Record<string, string>> = {
  2: data.provinces,
  4: data.cities,
  6: data.districts,
}
let sources: RegionSource[] = []

/** The province, city or district with this code, current or retired, or null. */
export const find = (code: string): Region | null => {
  const current = levels[code.length]

  if (!current || !/^\d+$/.test(code)) {
    return null
  }

  const region = { code, retired: false, replacedBy: null, retiredAfter: null }

  if (current[code]) {
    return { ...region, name: current[code] }
  }

  if (data.retired[code]) {
    const [name, retiredAfter, replacedBy] = data.retired[code]

    return { code, name, retired: true, replacedBy, retiredAfter }
  }

  for (const source of sources) {
    const name = source.name(code)

    if (name) {
      return { ...region, name }
    }
  }

  return null
}

/** The postal codes of a current district, from its villages. */
export const postalCodes = (districtCode: string): string[] => [
  ...(data.postalCodes[districtCode] ?? []),
]

/** Current district codes, optionally those starting with a prefix. */
export const districtCodes = (prefix = ''): string[] =>
  Object.keys(data.districts).filter((code) => code.startsWith(prefix))

/** Where the bundled data comes from. */
export const source = () => ({ ...data.source, history: [...data.source.history] })

/** Look codes the bundled data lacks up in another source too. */
export const extend = (extra: RegionSource): void => {
  sources.push(extra)
}

/** Forget the sources added with extend(). */
export const flushSources = (): void => {
  sources = []
}
