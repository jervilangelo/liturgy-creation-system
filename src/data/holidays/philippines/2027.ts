import type { HolidayYear, PhilippineHoliday } from './types'

// Verified 22 December 2026 against Proclamation No. 1427, s. 2026 (8 September 2026), which
// declares the 2027 regular holidays and special days. Eid'l Fitr and Eid'l Adha are fixed by
// separate proclamations on the recommendation of the National Commission on Muslim Filipinos;
// add them here when those are issued.
const src = { proclamationReference: 'Proclamation No. 1427, s. 2026', sourceUrl: 'https://lawphil.net/executive/proc/proc2026/proc_1427_2026.html', verifiedAt: '2026-12-22' }
const h = (date: string, name: string, type: PhilippineHoliday['type']): PhilippineHoliday =>
  ({ id: `${date}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, date, name, type, scope: 'national', ...src })

export const HOLIDAYS_2027: HolidayYear = {
  year: 2027,
  pending: ['Eid’l Fitr', 'Eid’l Adha'],
  holidays: [
    h('2027-01-01', 'New Year’s Day', 'regular'),
    h('2027-02-06', 'Chinese New Year', 'special-non-working'),
    h('2027-02-25', 'EDSA People Power Revolution Anniversary', 'special-working'),
    h('2027-03-25', 'Maundy Thursday', 'regular'),
    h('2027-03-26', 'Good Friday', 'regular'),
    h('2027-03-27', 'Black Saturday', 'special-non-working'),
    h('2027-04-09', 'Araw ng Kagitingan', 'regular'),
    h('2027-05-01', 'Labor Day', 'regular'),
    h('2027-06-12', 'Independence Day', 'regular'),
    h('2027-08-21', 'Ninoy Aquino Day', 'special-non-working'),
    h('2027-08-30', 'National Heroes Day', 'regular'),
    h('2027-11-01', 'All Saints’ Day', 'special-non-working'),
    h('2027-11-02', 'All Souls’ Day', 'special-non-working'),
    h('2027-11-30', 'Bonifacio Day', 'regular'),
    h('2027-12-08', 'Feast of the Immaculate Conception of Mary', 'special-non-working'),
    h('2027-12-24', 'Christmas Eve', 'special-non-working'),
    h('2027-12-25', 'Christmas Day', 'regular'),
    h('2027-12-30', 'Rizal Day', 'regular'),
    h('2027-12-31', 'Last Day of the Year', 'special-non-working'),
  ],
}
