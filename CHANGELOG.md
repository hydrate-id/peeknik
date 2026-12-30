# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-30

See "Upgrading from 0.x" in the README.

### Added

- Region data generated from [laravolt/indonesia](https://github.com/laravolt/indonesia)
  (`scripts/build-regions.mjs`), with 38 provinces and every Kemendagri code laravolt ever had since
  v0.30: a NIK issued before a region was split or moved (such as Merauke `9101`, now `9301`) stays
  valid, and `detail.region.replacedBy` names its successor.
- `errors` in the result, `peeknik.errors()`, `peeknik.isValid()` and `peeknik.messages`.
- `age`, `nextBirthday`, `postalCode`, `postalCodes`, `formatted` and `detail` in the result.
- `peeknik.kk()` for Kartu Keluarga numbers.
- `peeknik.generate()` and `peeknik.generateKk()` for test numbers.
- `peeknik.regions`: look codes up, and `extend()` with your own.
- The `today` option to read a number as of another day.
- A weekly GitHub Actions sync that releases a patch version when laravolt's data changes and every
  check passes.

### Changed

- A birth date that does not exist (day 32, 30 February, month 13) and serial `0000` are invalid.
- The birth year takes the latest century that does not put the date after today (WIB), so a NIK of
  someone born this year is no longer read as 1900s.
- Region names follow laravolt (`KAB. PEMALANG` is now `KABUPATEN PEMALANG`).
- A number above `Number.MAX_SAFE_INTEGER` is invalid instead of read with lost digits.
- Spaces around a string input are trimmed.
- Node.js 18 or newer.
