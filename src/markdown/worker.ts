import { renderMarkdown } from './engine'
self.onmessage = async ({ data }: MessageEvent<{ id: number; source: string; dark: boolean; preview?: boolean }>) => {
  try {
    const value = await renderMarkdown(data.source, data.dark, data.preview)
    self.postMessage({ id: data.id, value })
  } catch (error) { self.postMessage({ id: data.id, error: String(error) }) }
}
