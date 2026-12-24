import type { IssueStatus } from '@exam-prep/contracts/issues'

/** A closed report can be opened again, but no report becomes new again. */
const allowedFrom: Record<IssueStatus, readonly IssueStatus[]> = {
  new: [],
  in_progress: ['new', 'resolved', 'rejected'],
  resolved: ['new', 'in_progress'],
  rejected: ['new', 'in_progress'],
}

/** The statuses from which a report may move to `target`. */
export const statusesBefore = (target: IssueStatus) => allowedFrom[target]
