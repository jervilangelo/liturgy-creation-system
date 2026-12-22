/** A Philippine holiday as declared by proclamation. Dates are plain Asia/Manila calendar dates. */
export interface PhilippineHoliday {
  id: string
  /** YYYY-MM-DD, never converted through UTC. */
  date: string
  name: string
  type: 'regular' | 'special-non-working' | 'special-working'
  scope: 'national' | 'local'
  /** For local holidays: where it applies. */
  area?: string
  proclamationReference: string
  sourceUrl: string
  verifiedAt: string
}

/** One year's verified data, and anything announced but not yet proclaimed. */
export interface HolidayYear {
  year: number
  holidays: PhilippineHoliday[]
  /** Holidays whose dates are set by a later proclamation that hasn't been issued yet. */
  pending: string[]
}
