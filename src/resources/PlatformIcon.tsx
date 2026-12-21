import { Globe } from 'lucide-react'
import type { ResourceKind } from '../../shared/resources'

/**
 * Simplified platform glyphs drawn locally (no external image requests), sized by their box so
 * they never shift layout. They identify where a link opens; they aren't the platforms' logos.
 */
export function PlatformIcon({ kind, size = 28 }: { kind: ResourceKind; size?: number }) {
  const box = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false } as const
  switch (kind) {
    case 'sheets':
      return (
        <svg {...box}>
          <path d="M6 2h8.5L19 6.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#1E8E3E" />
          <path d="M14.5 2 19 6.5h-3A1.5 1.5 0 0 1 14.5 5Z" fill="#7BC88F" />
          <path d="M7.5 10.5h9v7h-9Zm1.5 1.5v1.25h2.25V12Zm3.75 0v1.25H15V12ZM9 14.75V16h2.25v-1.25Zm3.75 0V16H15v-1.25Z" fill="#fff" fillRule="evenodd" />
        </svg>
      )
    case 'docs':
      return (
        <svg {...box}>
          <path d="M6 2h8.5L19 6.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#1A73E8" />
          <path d="M14.5 2 19 6.5h-3A1.5 1.5 0 0 1 14.5 5Z" fill="#8AB4F8" />
          <path d="M7.5 11h9M7.5 14h9M7.5 17h6" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
    case 'drive':
      return (
        <svg {...box}>
          <path d="M8.6 3.5h6.8l6.1 10.6h-6.8Z" fill="#FBBC04" />
          <path d="M8.6 3.5 2.5 14.1l3.4 5.9L12 9.4Z" fill="#0F9D58" />
          <path d="M5.9 20h12.2l3.4-5.9H9.3Z" fill="#4285F4" />
        </svg>
      )
    case 'meet':
      return (
        <svg {...box}>
          <rect x="2" y="6" width="13.5" height="12" rx="2.5" fill="#00897B" />
          <path d="m15.5 10.6 4.9-3.4a1 1 0 0 1 1.6.8v8a1 1 0 0 1-1.6.8l-4.9-3.4Z" fill="#34A853" />
          <circle cx="8.75" cy="12" r="2.4" fill="#fff" />
        </svg>
      )
    case 'canva':
      return (
        <svg {...box}>
          <defs>
            <linearGradient id="resource-canva" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#00C4CC" />
              <stop offset="1" stopColor="#7D2AE8" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="10" fill="url(#resource-canva)" />
          <path d="M15.2 9.3A4 4 0 1 0 15.4 14.6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'website':
      return <Globe aria-hidden="true" width={size} height={size} strokeWidth={1.5} className="text-muted" />
  }
}
