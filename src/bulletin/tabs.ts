import { BookOpen, FileText, Image as ImageIcon, Layers, LayoutTemplate, Music, Shapes, Sparkles, Type } from 'lucide-react'

/** The editor's left panels. */
export const TABS = [
  ['pages', 'Pages', FileText],
  ['text', 'Text', Type],
  ['lyrics', 'Lyrics', Music],
  ['scripture', 'Scripture', BookOpen],
  ['variables', 'Liturgy Variables', Sparkles],
  ['images', 'Images', ImageIcon],
  ['shapes', 'Shapes', Shapes],
  ['layers', 'Layers', Layers],
  ['templates', 'Templates', LayoutTemplate],
] as const
export type Tab = (typeof TABS)[number][0]
