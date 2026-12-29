import type { FactoryTranslate } from '../locale.ts'

/** Human-readable age for a run timestamp or a live session's last update. */
export function relativeAge(timestamp: number, t: FactoryTranslate): string {
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000))

  if (minutes < 1) return t('run.age.justNow')

  if (minutes < 60) return t('run.age.minutes', { count: String(minutes) })

  const hours = Math.round(minutes / 60)

  if (hours < 24) return t('run.age.hours', { count: String(hours) })

  return t('run.age.days', { count: String(Math.round(hours / 24)) })
}
