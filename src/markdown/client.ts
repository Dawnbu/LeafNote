import type { Rendered } from './engine'
let worker: Worker | undefined
let next = 0
const pending = new Map<number, { resolve: (value: Rendered) => void; reject: (error: string) => void }>()
export function render(source: string, dark: boolean, preview = false): Promise<Rendered> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ id: number; value: Rendered; error?: string }>) => {
      const request = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) request?.reject(data.error)
      else request?.resolve(data.value)
    }
    worker.onerror = (event) => {
      for (const request of pending.values()) request.reject(event.message)
      pending.clear()
      worker?.terminate()
      worker = undefined
    }
  }
  const id = ++next
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ id, source, dark, preview })
  })
}
