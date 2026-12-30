// Calendar dates as UTC midnight, so no timezone or daylight saving can shift a day.

export interface Span {
  years: number
  months: number
  days: number
}

const WIB_OFFSET = 7 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

/** The date, or null when it does not exist (30 February, month 13). */
export const calendar = (year: number, month: number, day: number): Date | null => {
  const date = new Date(Date.UTC(year, month - 1, day))

  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date
    : null
}

/** The WIB (GMT+7) calendar date of a moment. */
export const wib = (moment: Date): Date => {
  const shifted = new Date(moment.getTime() + WIB_OFFSET)

  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()))
}

export const format = (date: Date): string => date.toISOString().slice(0, 10)

// The same day `months` later, or the last day of that month when it is shorter.
const addMonths = (date: Date, months: number): Date => {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), last)))
}

/** Whole years, months and days from one date to a later one. */
export const span = (from: Date, to: Date): Span => {
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth()

  if (addMonths(from, months) > to) {
    months--
  }

  return {
    years: Math.floor(months / 12),
    months: months % 12,
    days: Math.round((to.getTime() - addMonths(from, months).getTime()) / DAY),
  }
}

/** How long until the next birthday. A 29 February birthday falls on 28 February in other years. */
export const untilBirthday = (born: Date, today: Date): { months: number; days: number } => {
  const month = born.getUTCMonth() + 1
  const inYear = (year: number): Date =>
    calendar(year, month, born.getUTCDate()) ?? (calendar(year, month, 28) as Date)

  let next = inYear(today.getUTCFullYear())

  if (next <= today) {
    next = inYear(today.getUTCFullYear() + 1)
  }

  const { years, months, days } = span(today, next)

  return { months: years * 12 + months, days }
}
