import { renderMarkdown } from './engine'
self.onmessage = async ({ data }: MessageEvent<{ id: number; source: string; dark: boolean }>) => {
  try {
    const value = await renderMarkdown(data.source, data.dark)
    self.postMessage({ id: data.id, value })
  } catch (error) { self.postMessage({ id: data.id, error: String(error) }) }
}
