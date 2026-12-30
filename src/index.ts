import { calendar, format, span, untilBirthday, wib, Span } from './date'
import * as lookup from './lookup'

const MESSAGES = {
  not_numeric: 'The number must contain only digits.',
  length: 'The number must be exactly 16 digits.',
  province: 'The province code is unknown.',
  city: 'The city code is unknown.',
  district: 'The district code is unknown.',
  birth_date: 'The birth date is not a real date.',
  serial: 'The serial number cannot be 0000.',
}

// A number above Number.MAX_SAFE_INTEGER has already lost digits, so it is rejected.
const normalize = (value: string | number): string => {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? value.toString() : ''
  }

  return value.trim()
}

const formatErrors = (number: string): peeknik.Error[] => {
  if (!/^\d+$/.test(number)) {
    return ['not_numeric']
  }

  return number.length === 16 ? [] : ['length']
}

// Only the first unknown level is reported.
const regionOf = (number: string) => {
  const province = lookup.find(number.substring(0, 2))
  const region = lookup.find(number.substring(0, 4))
  const district = lookup.find(number.substring(0, 6))

  if (!province) {
    return { error: 'province' as const }
  }

  if (!region) {
    return { error: 'city' as const }
  }

  return district ? { detail: { province, region, district } } : { error: 'district' as const }
}

// The latest century that does not put the date after today.
const birthDate = (number: string, today: Date): Date | null => {
  const written = Number(number.substring(6, 8))
  const day = written > 40 ? written - 40 : written
  const month = Number(number.substring(8, 10))
  const year = Number(number.substring(10, 12))

  for (const century of [2000, 1900]) {
    const date = calendar(century + year, month, day)

    if (date && date <= today) {
      return date
    }
  }

  return null
}

const location = (number: string, detail: peeknik.Detail) => {
  const postalCodes = lookup.postalCodes(detail.district.code)

  return {
    province: detail.province.name,
    region: detail.region.name,
    district: detail.district.name,
    detail,
    postalCode: postalCodes[0] ?? null,
    postalCodes,
    formatted: number.match(/\d{4}/g)!.join('-'),
  }
}

const NOWHERE = {
  province: null,
  region: null,
  district: null,
  detail: null,
  postalCode: null,
  postalCodes: [] as string[],
  formatted: null,
}

const invalid = (errors: peeknik.Error[]): peeknik.Invalid => ({
  ...NOWHERE,
  postalCodes: [],
  valid: false,
  errors,
  gender: null,
  dob: null,
  age: null,
  nextBirthday: null,
  unique: null,
})

/** Everything a NIK tells, or the reasons it is not valid. */
function peeknik(nik: string | number, options: peeknik.Options = {}): peeknik.Result {
  const number = normalize(nik)
  const badFormat = formatErrors(number)

  if (badFormat.length) {
    return invalid(badFormat)
  }

  const today = wib(options.today ?? new Date())
  const born = birthDate(number, today)
  const unique = number.substring(12, 16)
  const { detail, error } = regionOf(number)
  const errors: peeknik.Error[] = error ? [error] : []

  if (!born) {
    errors.push('birth_date')
  }

  if (unique === '0000') {
    errors.push('serial')
  }

  if (errors.length || !detail || !born) {
    return invalid(errors)
  }

  return {
    ...location(number, detail),
    valid: true,
    errors: [],
    gender: Number(number.substring(6, 8)) > 40 ? 'F' : 'M',
    dob: format(born),
    age: span(born, today),
    nextBirthday: untilBirthday(born, today),
    unique,
  }
}

// A random current district, then six date digits and a serial.
const compose = (prefix: string | undefined, date: Date, female: boolean): string => {
  const codes = lookup.districtCodes(prefix)

  if (!codes.length) {
    throw new RangeError(`No district matches the code ${prefix}.`)
  }

  const [year, month, day] = format(date).split('-')

  return [
    codes[Math.floor(Math.random() * codes.length)],
    String(Number(day) + (female ? 40 : 0)).padStart(2, '0'),
    month,
    year.substring(2),
    String(1 + Math.floor(Math.random() * 9999)).padStart(4, '0'),
  ].join('')
}

const randomDate = (): Date => {
  const span = 70 * 365.25 * 24 * 60 * 60 * 1000

  return wib(new Date(Date.now() - Math.floor(Math.random() * span)))
}

namespace peeknik {
  export type Error = keyof typeof MESSAGES
  export type Region = lookup.Region
  export type RegionSource = lookup.RegionSource

  export interface Options {
    /** Read the number as of this moment instead of now. */
    today?: Date
  }

  export interface Detail {
    province: Region
    region: Region
    district: Region
  }

  export interface Location {
    province: string
    region: string
    district: string
    detail: Detail
    postalCode: string | null
    postalCodes: string[]
    formatted: string
  }

  export interface Valid extends Location {
    valid: true
    errors: Error[]
    gender: 'M' | 'F'
    /** WIB calendar date, YYYY-MM-DD. */
    dob: string
    age: Span
    nextBirthday: { months: number; days: number }
    unique: string
  }

  export type Empty<T> = { [K in keyof T]: K extends 'postalCodes' ? string[] : null }

  export interface Invalid extends Empty<Location> {
    valid: false
    errors: Error[]
    gender: null
    dob: null
    age: null
    nextBirthday: null
    unique: null
  }

  export type Result = Valid | Invalid

  export type KkResult =
    | (Location & { valid: true; errors: Error[] })
    | (Empty<Location> & { valid: false; errors: Error[] })

  export interface GenerateOptions {
    /** A province (2 digits), city (4) or district (6) code to generate in. */
    code?: string
    gender?: 'M' | 'F'
    /** YYYY-MM-DD */
    dob?: string
  }

  export const messages: Readonly<Record<Error, string>> = MESSAGES
  export const regions = lookup

  export const errors = (nik: string | number, options?: Options): Error[] =>
    peeknik(nik, options).errors

  export const isValid = (nik: string | number, options?: Options): boolean =>
    peeknik(nik, options).valid

  /** A KK is checked on its format and region only; older cards do not always hold a date. */
  export const kk = (value: string | number): KkResult => {
    const number = normalize(value)
    const badFormat = formatErrors(number)
    const { detail, error } = badFormat.length
      ? { detail: undefined, error: undefined }
      : regionOf(number)

    if (!detail) {
      return {
        ...NOWHERE,
        postalCodes: [],
        valid: false,
        errors: error ? [error] : badFormat,
      }
    }

    return { ...location(number, detail), valid: true, errors: [] }
  }

  /** A random valid NIK. It may belong to a real person, so keep it out of anything public. */
  export const generate = ({ code, gender, dob }: GenerateOptions = {}): string => {
    let date = randomDate()

    if (dob !== undefined) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob)
      const parsed = match && calendar(Number(match[1]), Number(match[2]), Number(match[3]))

      if (!parsed) {
        throw new RangeError('The dob must be a real date as YYYY-MM-DD.')
      }

      date = parsed
    }

    const female = gender ? gender === 'F' : Math.random() < 0.5

    return compose(code, date, female)
  }

  /** A random valid KK number. */
  export const generateKk = ({ code }: Pick<GenerateOptions, 'code'> = {}): string =>
    compose(code, randomDate(), false)
}

export = peeknik
