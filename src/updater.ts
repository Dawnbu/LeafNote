import { useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { version as webVersion } from '../package.json'
import { desktop } from './desktop'
import { flushBeforeInstall, update } from './state'

export const releasesUrl = 'https://github.com/Dawnbu/LeafNote/releases'
type Stage = 'checking' | 'downloading' | 'saving' | 'installing'
type Status = { stage: 'idle' | 'latest' } | { stage: Stage; version?: string; percent?: number } |
  { stage: 'error'; failedAt: Stage; detail: string }

export async function updateInfo() {
  if (!desktop) return { version: webVersion, available: false }
  const [version, available] = await Promise.all([getVersion(), invoke<boolean>('updater_available')])
  return { version, available }
}

export function useUpdater() {
  const [status, setStatus] = useState<Status>({ stage: 'idle' })
  const running = useRef(false)
  async function run() {
    if (running.current) return
    running.current = true
    let candidate: Update | null = null
    let stage: Stage = 'checking'
    setStatus({ stage })
    try {
      candidate = await check({ timeout: 20_000 })
      if (!candidate) { setStatus({ stage: 'latest' }); return }
      const { version } = candidate
      let total = 0
      let downloaded = 0
      stage = 'downloading'
      setStatus({ stage, version })
      await candidate.download((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0
        if (event.event === 'Progress') downloaded += event.data.chunkLength
        setStatus({ stage: 'downloading', version, percent: total ? Math.min(100, Math.floor(100 * downloaded / total)) : undefined })
      }, { timeout: 300_000 })
      update({ installingUpdate: true })
      stage = 'saving'
      setStatus({ stage, version })
      await flushBeforeInstall()
      stage = 'installing'
      setStatus({ stage, version })
      await candidate.install({ restartAfterInstall: true })
      // Windows closes this process when the installer launches.
      return
    } catch (error) {
      setStatus({ stage: 'error', failedAt: stage, detail: String(error) })
    } finally {
      void candidate?.close().catch(console.error)
      update({ installingUpdate: false })
      running.current = false
    }
  }
  return { status, run, busy: status.stage !== 'idle' && status.stage !== 'latest' && status.stage !== 'error' }
}
