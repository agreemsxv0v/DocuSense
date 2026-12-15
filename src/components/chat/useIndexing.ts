'use client'

import { useEffect } from 'react'

type Step = { state: 'ready' } | { state: 'working'; isComplete: boolean; retryAfterMs: number } | { state: 'error'; retryAfterMs: number }

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true })
  })

/**
 * Keeps preparing a large file for search for as long as the page is open. Each request prepares as
 * many pieces as fit in it and saves how far it got, so a refresh, a closed tab or a stopped server
 * only means the next request starts from there. `onProgress` is called after each one.
 */
export const useIndexing = (fileId: string, isOn: boolean, onProgress: () => void) => {
  useEffect(() => {
    if (!isOn) return
    const controller = new AbortController()
    const { signal } = controller

    const run = async () => {
      while (!signal.aborted) {
        let retryAfterMs = 30_000
        try {
          const response = await fetch(`/api/index/${fileId}`, { method: 'POST', signal })
          // signed out or gone: nothing more to do from here
          if (response.status === 401 || response.status === 404) return
          const step = (await response.json()) as Step
          retryAfterMs = step.state === 'ready' ? 0 : step.retryAfterMs
          onProgress()
          if (step.state === 'ready' || (step.state === 'working' && step.isComplete)) return
        } catch {
          // offline or a stopped request: try again later
        }
        await wait(retryAfterMs, signal)
      }
    }
    void run()
    return () => controller.abort()
    // onProgress changes on every render and must not restart the loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, isOn])
}
