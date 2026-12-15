/** One bullet point in a review section. Multiline text is kept exactly as typed. */
export interface ReviewItem {
  id: string
  text: string
}

export interface ReviewSection {
  /** Stable id: survives renames and reordering. */
  id: string
  title: string
  items: ReviewItem[]
}

export type ReviewStatus = 'draft' | 'finalized'

export interface ServiceReview {
  /** Database id; absent until first saved. */
  id?: string
  /** The Sunday being reviewed (YYYY-MM-DD). One review per date. */
  serviceDate: string
  meetingDate: string
  /** HH:MM (24-hour). */
  meetingTime: string
  attendees: string[]
  sections: ReviewSection[]
  status: ReviewStatus
  version: number
  updatedBy: string | null
  finalizedAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** A row in History. */
export interface ReviewSummary {
  serviceDate: string
  meetingDate: string | null
  attendees: number
  sections: number
  status: ReviewStatus
  updatedAt: string
  preacher?: string
}
