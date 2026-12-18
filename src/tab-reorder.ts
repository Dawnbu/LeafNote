import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { state, update } from './state'

// Native file drops belong to Tauri. Keep tab reordering within the WebView.
export function useTabReorder(select: (path: string) => void) {
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; path: string; start: number; x: number; y: number } | null>(null)
  const moved = useRef(false)
  const frame = useRef(0)
  const [drop, setDrop] = useState<{ path: string; gap: number } | null>(null)

  function gapAt(x: number, y: number, path: string) {
    const strip = bar.current!
    const bounds = strip.getBoundingClientRect()
    if (y < bounds.top - 12 || y > bounds.bottom + 12 || x < bounds.left - 12 || x > bounds.right + 12) return -1
    const tabs = strip.querySelectorAll<HTMLElement>('.tab')
    const from = state().tabs.findIndex(tab => tab.path === path)
    for (const [index, tab] of tabs.entries()) {
      const rect = tab.getBoundingClientRect()
      // Dropping on the label's center should swap adjacent tabs in either direction.
      const threshold = index > from ? 1 / 3 : 2 / 3
      if (x < rect.left + rect.width * threshold) return index
    }
    return tabs.length
  }
  function track() {
    const current = drag.current
    if (!current || !bar.current) return
    const { x, y, path } = current
    const gap = gapAt(x, y, path)
    setDrop(old => old?.gap === gap && old.path === path ? old : { path, gap })
    const { left, right } = bar.current.getBoundingClientRect()
    const speed = x < left + 30 ? -10 : x > right - 30 ? 10 : 0
    if (gap >= 0 && speed) {
      const before = bar.current.scrollLeft
      bar.current.scrollLeft += speed
      if (bar.current.scrollLeft !== before) frame.current = requestAnimationFrame(track)
    }
  }
  function cancel() {
    cancelAnimationFrame(frame.current)
    drag.current = null
    setDrop(null)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function label(path: string) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || drag.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        moved.current = false
        drag.current = { id: event.pointerId, path, start: event.clientX, x: event.clientX, y: event.clientY }
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const current = drag.current
        if (!current || current.id !== event.pointerId) return
        if (!moved.current && Math.abs(event.clientX - current.start) < 5) return
        moved.current = true
        current.x = event.clientX
        current.y = event.clientY
        cancelAnimationFrame(frame.current)
        track()
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        if (drag.current?.id !== event.pointerId) return
        cancel()
        if (!moved.current) return
        const gap = gapAt(event.clientX, event.clientY, path)
        update(s => {
          const from = s.tabs.findIndex(tab => tab.path === path)
          if (gap < 0 || from < 0 || gap === from || gap === from + 1) return s
          const tabs = s.tabs.slice()
          const [tab] = tabs.splice(from, 1)
          tabs.splice(gap > from ? gap - 1 : gap, 0, tab)
          return { tabs }
        })
      },
      onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
        if (drag.current?.id === event.pointerId) cancel()
      },
      onClick(event: React.MouseEvent) {
        if (!moved.current || !event.detail) select(path)
      },
    }
  }
  return { bar, drop, label }
}
