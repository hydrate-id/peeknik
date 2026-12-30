import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import peeknik from './index'

const today = new Date('2026-12-30T05:00:00Z')
const nik = (value: string | number) => peeknik(value, { today })

describe('peeknik', () => {
  afterEach(() => peeknik.regions.flushSources())

  it('parses a valid male nik', () => {
    const result = nik('3327081203970040')

    assert.equal(result.valid, true)
    assert.deepEqual(result.errors, [])
    assert.equal(result.province, 'JAWA TENGAH')
    assert.equal(result.region, 'KABUPATEN PEMALANG')
    assert.equal(result.district, 'PEMALANG')
    assert.equal(result.gender, 'M')
    assert.equal(result.dob, '1997-03-12')
    assert.equal(result.unique, '0040')
    assert.equal(result.formatted, '3327-0812-0397-0040')
    assert.deepEqual(result.age, { years: 29, months: 9, days: 18 })
    assert.deepEqual(result.nextBirthday, { months: 2, days: 12 })
  })

  it('accepts numeric input and subtracts 40 from the day of a woman', () => {
    const result = nik(3327085203970040)

    assert.equal(result.gender, 'F')
    assert.equal(result.dob, '1997-03-12')
  })

  it('rejects a number too large to keep its digits', () => {
    assert.deepEqual(peeknik(Number('9101011501900001') + 1e16).errors, ['not_numeric'])
  })

  it('reads the current year as this century until today', () => {
    assert.equal(nik('3327083012260001').dob, '2026-12-30')
    assert.equal(nik('3327083112260001').dob, '1926-12-31')
  })

  it('takes today from the wib calendar', () => {
    const lateUtc = new Date('2026-12-30T18:00:00Z')

    assert.equal(peeknik('3327083112260001', { today: lateUtc }).dob, '2026-12-31')
  })

  it('accepts 29 february in a leap year only', () => {
    assert.equal(nik('3327082902000001').dob, '2000-02-29')
    assert.deepEqual(nik('3327082902010001').errors, ['birth_date'])
  })

  it('reports each reason', () => {
    assert.deepEqual(nik('12a').errors, ['not_numeric'])
    assert.deepEqual(nik('123').errors, ['length'])
    assert.deepEqual(nik('9927081203970040').errors, ['province'])
    assert.deepEqual(nik('3399081203970040').errors, ['city'])
    assert.deepEqual(nik('3327991203970040').errors, ['district'])
    assert.deepEqual(nik('3327083203970000').errors, ['birth_date', 'serial'])
  })

  it('returns nothing but the errors for an invalid nik', () => {
    const result = nik('123')

    assert.equal(result.valid, false)
    assert.equal(result.province, null)
    assert.equal(result.dob, null)
    assert.deepEqual(result.postalCodes, [])
  })

  it('keeps a code from before a region moved', () => {
    const result = nik('9101011501900001')

    assert.equal(result.valid, true)
    assert.equal(result.region, 'KABUPATEN MERAUKE')
    assert.equal(result.detail?.region.retired, true)
    assert.equal(result.detail?.region.replacedBy, '9301')
  })

  it('checks a kk on format and region only', () => {
    assert.equal(peeknik.kk('3327089999990000').valid, true)
    assert.deepEqual(peeknik.kk('3327991203970040').errors, ['district'])
    assert.deepEqual(peeknik.kk('1').errors, ['length'])
  })

  it('generates numbers that are valid', () => {
    for (let i = 0; i < 200; i++) {
      assert.equal(peeknik.isValid(peeknik.generate()), true)
      assert.equal(peeknik.kk(peeknik.generateKk()).valid, true)
    }

    const result = nik(peeknik.generate({ code: '3327', gender: 'F', dob: '1999-01-25' }))

    assert.equal(result.region, 'KABUPATEN PEMALANG')
    assert.equal(result.gender, 'F')
    assert.equal(result.dob, '1999-01-25')
    assert.throws(() => peeknik.generate({ code: '99' }), RangeError)
    assert.throws(() => peeknik.generate({ dob: '1999-02-30' }), RangeError)
  })

  it('asks an extra source for unknown codes only', () => {
    peeknik.regions.extend({ name: (code) => (code === '332799' ? 'BARU' : 'LAIN') })

    assert.equal(nik('3327991203970040').district, 'BARU')
    assert.equal(nik('3327081203970040').district, 'PEMALANG')
  })
})
