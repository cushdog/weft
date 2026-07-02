import { useSyncExternalStore } from 'react'
import type { ReactElement } from 'react'
import * as reg from '../terminals'

/** busy = output flowing · unread = new output while away · attention = agent waiting */
export function ActivityDot({ tabId }: { tabId: string }): ReactElement | null {
  const status = useSyncExternalStore(reg.subscribeActivity, () => reg.statusOf(tabId))
  if (status === 'idle') return null
  return <span className={'adot ' + status} title={status} />
}

export function useThreadBusy(tabIds: string[]): boolean {
  return useSyncExternalStore(reg.subscribeActivity, () =>
    tabIds.some((id) => reg.statusOf(id) === 'busy')
  )
}

export function useThreadAttention(tabIds: string[]): boolean {
  return useSyncExternalStore(reg.subscribeActivity, () =>
    tabIds.some((id) => reg.statusOf(id) === 'attention')
  )
}
