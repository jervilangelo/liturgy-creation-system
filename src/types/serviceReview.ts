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
  content: string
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
  status: ReviewStatus
  updatedAt: string
  preacher?: string
}
