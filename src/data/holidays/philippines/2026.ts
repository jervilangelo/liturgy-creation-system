import type { HolidayYear, PhilippineHoliday } from './types'

// Verified 22 December 2026 against the proclamation texts:
// Proclamation No. 1006, s. 2025 (3 September 2025) — the 2026 holidays;
// Proclamation No. 1189, s. 2026 (12 March 2026) — Eid'l Fitr;
// Proclamation No. 1264, s. 2026 (21 May 2026) — Eid'l Adha;
// Proclamation No. 1447, s. 2026 (17 September 2026) — ASEAN Summit days, National Capital Region only.
const verifiedAt = '2026-12-22'
const P1006 = { proclamationReference: 'Proclamation No. 1006, s. 2025', sourceUrl: 'https://lawphil.net/executive/proc/proc2025/proc_1006_2025.html', verifiedAt }
const h = (date: string, name: string, type: PhilippineHoliday['type'], src = P1006, scope: PhilippineHoliday['scope'] = 'national', area?: string): PhilippineHoliday =>
  ({ id: `${date}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, date, name, type, scope, ...(area ? { area } : {}), ...src })

export const HOLIDAYS_2026: HolidayYear = {
  year: 2026,
  pending: [],
  holidays: [
    h('2026-01-01', 'New Year’s Day', 'regular'),
    h('2026-02-17', 'Chinese New Year', 'special-non-working'),
    h('2026-02-25', 'EDSA People Power Revolution Anniversary', 'special-working'),
    h('2026-03-20', 'Eid’l Fitr (Feast of Ramadhan)', 'regular', { proclamationReference: 'Proclamation No. 1189, s. 2026', sourceUrl: 'https://lawphil.net/executive/proc/proc2026/proc_1189_2026.html', verifiedAt }),
    h('2026-04-02', 'Maundy Thursday', 'regular'),
    h('2026-04-03', 'Good Friday', 'regular'),
    h('2026-04-04', 'Black Saturday', 'special-non-working'),
    h('2026-04-09', 'Araw ng Kagitingan', 'regular'),
    h('2026-05-01', 'Labor Day', 'regular'),
    h('2026-05-27', 'Eid’l Adha (Feast of Sacrifice)', 'regular', { proclamationReference: 'Proclamation No. 1264, s. 2026', sourceUrl: 'https://lawphil.net/executive/proc/proc2026/proc_1264_2026.html', verifiedAt }),
    h('2026-06-12', 'Independence Day', 'regular'),
    h('2026-08-21', 'Ninoy Aquino Day', 'special-non-working'),
    h('2026-08-31', 'National Heroes Day', 'regular'),
    h('2026-11-01', 'All Saints’ Day', 'special-non-working'),
    h('2026-11-02', 'All Souls’ Day', 'special-non-working'),
    ...['2026-11-16', '2026-11-17', '2026-11-18'].map((d) =>
      h(d, '49th ASEAN Summit and Related Summits', 'special-non-working', { proclamationReference: 'Proclamation No. 1447, s. 2026', sourceUrl: 'https://lawphil.net/executive/proc/proc2026/proc_1447_2026.html', verifiedAt }, 'local', 'National Capital Region')),
    h('2026-11-30', 'Bonifacio Day', 'regular'),
    h('2026-12-08', 'Feast of the Immaculate Conception of Mary', 'special-non-working'),
    h('2026-12-24', 'Christmas Eve', 'special-non-working'),
    h('2026-12-25', 'Christmas Day', 'regular'),
    h('2026-12-30', 'Rizal Day', 'regular'),
    h('2026-12-31', 'Last Day of the Year', 'special-non-working'),
  ],
}
