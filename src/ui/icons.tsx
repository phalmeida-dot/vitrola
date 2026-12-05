import type { SVGProps } from 'react'

type IconName =
  | 'home'
  | 'search'
  | 'music'
  | 'list'
  | 'settings'
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'shuffle'
  | 'repeat'
  | 'repeat1'
  | 'heart'
  | 'heartFill'
  | 'plus'
  | 'queue'
  | 'clock'
  | 'video'
  | 'close'
  | 'back'
  | 'more'
  | 'trash'
  | 'download'
  | 'upload'
  | 'paste'
  | 'check'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'grip'
  | 'share'
  | 'radio'

const filled = new Set<IconName>(['play', 'pause', 'heartFill'])

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill={filled.has(name) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {paths(name)}
    </svg>
  )
}

function paths(name: IconName) {
  switch (name) {
    case 'home':
      return <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z" />
    case 'search':
      return <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>
    case 'music':
      return <><path d="M9 18V6l11-2v12" /><path d="M9 18a2.5 2.5 0 1 1-2.5-2.5A2.5 2.5 0 0 1 9 18Zm11-2a2.5 2.5 0 1 1-2.5-2.5A2.5 2.5 0 0 1 20 16Z" /></>
    case 'list':
      return <path d="M9 7h11M9 12h11M9 17h11M5 7h.01M5 12h.01M5 17h.01" />
    case 'settings':
      return <><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>
    case 'play':
      return <path d="M8 5.5v13l11-6.5L8 5.5Z" stroke="none" />
    case 'pause':
      return <path d="M7 5h3.2v14H7V5Zm6.8 0H17v14h-3.2V5Z" stroke="none" />
    case 'next':
      return <path d="M6 6.5v11l8-5.5-8-5.5ZM16 6.5v11" />
    case 'prev':
      return <path d="M18 6.5v11l-8-5.5 8-5.5ZM8 6.5v11" />
    case 'shuffle':
      return <path d="M4 7h3l10 10h3M17 7h3M4 17h3l3.2-3.2M14 10.2 17 7" />
    case 'repeat':
      return <path d="M17 2v4h4M7 22v-4H3M20 12a8 8 0 0 0-14.5-4.5L3 10M4 12a8 8 0 0 0 14.5 4.5L21 14" />
    case 'repeat1':
      return <><path d="M17 2v4h4M7 22v-4H3M20 12a8 8 0 0 0-14.5-4.5L3 10M4 12a8 8 0 0 0 14.5 4.5L21 14" /><path d="M11 8.5h2.2V15" /><path d="M10.6 15h3.2" /></>
    case 'heart':
      return <path d="M12 19s-7-4.4-7-8.5A3.5 3.5 0 0 1 12 8a3.5 3.5 0 0 1 7 2.5C19 14.6 12 19 12 19Z" />
    case 'heartFill':
      return <path d="M12 19s-7-4.4-7-8.5A3.5 3.5 0 0 1 12 8a3.5 3.5 0 0 1 7 2.5C19 14.6 12 19 12 19Z" stroke="none" />
    case 'plus':
      return <path d="M12 5v14M5 12h14" />
    case 'queue':
      return <path d="M4 7h10M4 12h10M4 17h6M16 10v8M13 15l3 3 3-3" />
    case 'clock':
      return <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 2" /></>
    case 'video':
      return <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-2v8l-5-2v-4Z" /></>
    case 'close':
      return <path d="M6 6l12 12M18 6 6 18" />
    case 'back':
      return <path d="M15 5 8 12l7 7" />
    case 'more':
      return <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="2.8" />
    case 'trash':
      return <path d="M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13" />
    case 'download':
      return <path d="M12 4v11M8 11l4 4 4-4M5 19h14" />
    case 'upload':
      return <path d="M12 16V5M8 9l4-4 4 4M5 19h14" />
    case 'paste':
      return <path d="M8 6h8M9 4h6v4H9V4ZM7 8h10v12H7V8Z" />
    case 'check':
      return <path d="m5 12 5 5 9-10" />
    case 'sun':
      return <><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>
    case 'moon':
      return <path d="M16 3.5A8 8 0 1 0 20.5 14 6.5 6.5 0 0 1 16 3.5Z" />
    case 'monitor':
      return <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>
    case 'grip':
      return <path d="M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01" strokeWidth="2.8" />
    case 'share':
      return <><circle cx="6.5" cy="12" r="2.2" /><circle cx="17" cy="6.5" r="2.2" /><circle cx="17" cy="17.5" r="2.2" /><path d="m8.4 11 6.4-3.4M8.4 13l6.4 3.4" /></>
    case 'radio':
      return <><path d="M4.5 15a8 8 0 0 1 15 0" /><path d="M7.5 15a5 5 0 0 1 9 0" /><circle cx="12" cy="16.5" r="1.4" fill="currentColor" stroke="none" /></>
    default:
      return null
  }
}

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="16" cy="16" r="8" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="16" cy="16" r="3.2" fill="currentColor" />
    </svg>
  )
}
