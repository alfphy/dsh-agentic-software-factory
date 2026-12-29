/**
 * A work item is the work to do: its title and description.
 *
 * Execution configuration (prompt, workflow template, approval mode) belongs to
 * the Run, never to the Work Item.
 */
export interface WorkItem {
  readonly id: string
  readonly number: number
  readonly title: string
  readonly description: string
  readonly createdAt: number
  /** Legacy optional field still readable from stored records; no longer produced. */
  readonly githubIssue?: string | undefined
}

/** User-entered work item fields before trimming and validation. */
export interface WorkItemDraft {
  readonly title: string
  readonly description: string
}

export type WorkItemField = 'title' | 'description'

export class WorkItemValidationError extends RangeError {
  readonly field: WorkItemField

  constructor(field: WorkItemField, message: string) {
    super(message)
    this.name = 'WorkItemValidationError'
    this.field = field
  }
}

/** Which required work item fields are still blank after trimming. */
export interface WorkItemDraftErrors {
  readonly title: boolean
  readonly description: boolean
}

export function workItemDraftErrors(draft: WorkItemDraft): WorkItemDraftErrors {
  return {
    title: draft.title.trim().length === 0,
    description: draft.description.trim().length === 0,
  }
}

/** Trim and validate the two user-entered Work Item fields. */
export function workItemInputFromDraft(draft: WorkItemDraft): WorkItemDraft {
  const title = draft.title.trim()
  const description = draft.description.trim()

  if (title.length === 0) throw new WorkItemValidationError('title', 'A work item needs a title')

  if (description.length === 0) throw new WorkItemValidationError('description', 'A work item needs a description')

  return { title, description }
}

export function workItemIdForNumber(number: number): string {
  return `work-item-${number}`
}

/** Build a new Work Item with a workspace-local number from a validated draft. */
export function createWorkItem(number: number, createdAt: number, draft: WorkItemDraft): WorkItem {
  if (!Number.isInteger(number) || number < 1) {
    throw new RangeError('A work item number must be a positive integer')
  }

  if (!Number.isFinite(createdAt)) throw new RangeError('A work item needs a finite createdAt')

  const input = workItemInputFromDraft(draft)

  return {
    id: workItemIdForNumber(number),
    number,
    title: input.title,
    description: input.description,
    createdAt,
  }
}

/** Normalize a stored Work Item, returning null when its fields are unusable. */
export function normalizeStoredWorkItem(workItem: WorkItem): WorkItem | null {
  try {
    const id = workItem.id.trim()
    const number = workItem.number
    const createdAt = workItem.createdAt
    const title = workItem.title.trim()
    const description = workItem.description.trim()

    if (id.length === 0 || title.length === 0 || description.length === 0) return null

    const canonical = /^work-item-(\d+)$/.exec(id)

    if (canonical !== null && Number(canonical[1]) !== number) return null

    if (!Number.isInteger(number) || number < 1) return null

    if (!Number.isFinite(createdAt)) return null

    const base: WorkItem = { id, number, title, description, createdAt }
    const rawIssue = workItem.githubIssue

    const githubIssue =
      rawIssue === undefined || rawIssue === null ? '' : String(rawIssue).trim()

    return githubIssue.length === 0 ? base : { ...base, githubIssue }
  } catch {
    return null
  }
}
