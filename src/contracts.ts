export type Fact = number | boolean | string
export type Facts = Readonly<Record<string, Fact | null>>
export type Rows = Readonly<Record<string, readonly (string | null)[]>>

export interface SourceFrame {
  readonly runId: string
  readonly sourceId: string
  readonly generation: number
  readonly sequence: number
  readonly atMs: number
}

export interface Candidate extends SourceFrame {
  readonly facts: Facts
  readonly rows?: Rows
  readonly confidence?: Readonly<Record<string, number>>
  readonly transient?: boolean
}

export function formatSlot(name: string | null, attack?: number | null, health?: number | null, badges: string[] = []): string | null {
  const golden = badges.includes('golden') ? 'Golden ' : ''
  const tags = badges.filter(tag => tag !== 'golden')
  const stats = attack != null || health != null ? ' ' + (attack ?? '?') + '/' + (health ?? '?') : ''
  if (!name && !stats && !badges.length) return null
  return golden + (name ?? '?') + stats + (tags.length ? ' [' + tags.join(',') + ']' : '')
}
