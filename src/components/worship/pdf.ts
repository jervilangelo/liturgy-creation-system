import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { supabase } from '../../lib/supabase'
export const bucket = supabase?.storage.from('worship-chords')
export async function loadPdf(blob: Blob) {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = worker
  const task = pdf.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) })
  task.onPassword = () => {
    void task.destroy()
  }
  try {
    return await task.promise
  } catch (error) {
    void task.destroy()
    throw error
  }
}
