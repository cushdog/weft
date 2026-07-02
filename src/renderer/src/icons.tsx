// Weft's icon system: hand-drawn inline SVG on a 16px grid.
// Stroke 1.5, round caps — one family, no image assets anywhere.

import type { CSSProperties, ReactElement } from 'react'

export type IconName =
  | 'plus'
  | 'x'
  | 'chevron'
  | 'terminal'
  | 'sparkle'
  | 'split'
  | 'pin'
  | 'search'
  | 'gear'
  | 'sun'
  | 'moon'
  | 'command'
  | 'send'
  | 'eye'
  | 'eye-off'
  | 'history'
  | 'return'
  | 'folder'
  | 'copy'
  | 'check'
  | 'restart'
  | 'sidebar'
  | 'arrow-up'
  | 'arrow-down'
  | 'dots'
  | 'alert'
  | 'bell'
  | 'pencil'
  | 'trash'
  | 'external'
  | 'info'
  | 'keyboard'
  | 'broom'
  | 'clipboard'

const paths: Record<IconName, ReactElement> = {
  plus: (
    <>
      <path d="M8 3.2v9.6" />
      <path d="M3.2 8h9.6" />
    </>
  ),
  x: (
    <>
      <path d="M4.2 4.2l7.6 7.6" />
      <path d="M11.8 4.2l-7.6 7.6" />
    </>
  ),
  chevron: <path d="M6 3.8L10.2 8L6 12.2" />,
  terminal: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M4.8 6.2l2 1.8-2 1.8" />
      <path d="M8.6 10.2h2.6" />
    </>
  ),
  sparkle: (
    <path
      d="M8 1.6c.62 3.1 1.68 4.16 4.78 4.78.34.07.34.55 0 .62-3.1.62-4.16 1.68-4.78 4.78-.07.34-.55.34-.62 0-.62-3.1-1.68-4.16-4.78-4.78-.34-.07-.34-.55 0-.62 3.1-.62 4.16-1.68 4.78-4.78.07-.34.55-.34.62 0z"
      fill="currentColor"
      stroke="none"
    />
  ),
  split: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M9.4 3v10" />
    </>
  ),
  pin: (
    <>
      <circle cx="10.1" cy="5.9" r="2.8" fill="currentColor" stroke="none" />
      <path d="M8.2 7.8l-4.6 4.6" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2l3.4 3.4" />
    </>
  ),
  gear: (
    <>
      <path d="M2.2 4.1h2.1M7.7 4.1h6.1" />
      <circle cx="5.9" cy="4.1" r="1.7" />
      <path d="M2.2 8h6M11.8 8h2" />
      <circle cx="10" cy="8" r="1.7" />
      <path d="M2.2 11.9h1M6.8 11.9h7" />
      <circle cx="5" cy="11.9" r="1.7" />
    </>
  ),
  sun: (
    <>
      <circle cx="8" cy="8" r="2.7" />
      <path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M12.5 3.5l-1.3 1.3M4.8 11.2l-1.3 1.3" />
    </>
  ),
  moon: <path d="M13.2 9.7A5.6 5.6 0 1 1 6.3 2.8a4.5 4.5 0 0 0 6.9 6.9z" />,
  command: (
    <>
      <rect x="5.7" y="5.7" width="4.6" height="4.6" />
      <circle cx="3.6" cy="3.6" r="1.9" />
      <circle cx="12.4" cy="3.6" r="1.9" />
      <circle cx="3.6" cy="12.4" r="1.9" />
      <circle cx="12.4" cy="12.4" r="1.9" />
    </>
  ),
  send: (
    <>
      <path d="M14 2.2L7.4 13.3l-1.5-4.8L1.2 6.7z" />
      <path d="M14 2.2L5.9 8.5" />
    </>
  ),
  eye: (
    <>
      <path d="M1.8 8S4.2 3.9 8 3.9 14.2 8 14.2 8 11.8 12.1 8 12.1 1.8 8 1.8 8z" />
      <circle cx="8" cy="8" r="1.9" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M3.2 4.6C2.2 5.6 1.8 8 1.8 8s2.4 4.1 6.2 4.1c1.1 0 2.1-.3 3-.8M6.6 4.1c.4-.1.9-.2 1.4-.2 3.8 0 6.2 4.1 6.2 4.1s-.5 1-1.5 2" />
      <path d="M3 13L13 3" />
    </>
  ),
  history: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M8 4.8V8l2.3 1.4" />
    </>
  ),
  return: (
    <>
      <path d="M13 4.5v2.8a2.2 2.2 0 0 1-2.2 2.2H3.6" />
      <path d="M6 6.7L3.2 9.5 6 12.3" />
    </>
  ),
  folder: (
    <>
      <path d="M2.2 4.6c0-.7.5-1.2 1.2-1.2h2.8l1.5 1.7h5c.7 0 1.2.5 1.2 1.2v5.5c0 .7-.5 1.2-1.2 1.2H3.4c-.7 0-1.2-.5-1.2-1.2z" />
    </>
  ),
  copy: (
    <>
      <rect x="5.4" y="5.4" width="8" height="8" rx="1.6" />
      <path d="M10.6 3.4v-.2A1.2 1.2 0 0 0 9.4 2H3.8a1.2 1.2 0 0 0-1.2 1.2v5.6a1.2 1.2 0 0 0 1.2 1.2h.2" />
    </>
  ),
  check: <path d="M3.2 8.6l3.1 3.1 6.5-7.4" />,
  restart: (
    <>
      <path d="M2.6 3.2v3.4H6" />
      <path d="M3 9.4a5.3 5.3 0 1 0 .5-4L2.6 6.6" />
    </>
  ),
  sidebar: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M6.2 3v10" />
    </>
  ),
  'arrow-up': (
    <>
      <path d="M8 13V3.4" />
      <path d="M3.8 7.4L8 3.2l4.2 4.2" />
    </>
  ),
  'arrow-down': (
    <>
      <path d="M8 3v9.6" />
      <path d="M3.8 8.6L8 12.8l4.2-4.2" />
    </>
  ),
  dots: (
    <>
      <circle cx="3.4" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12.6" cy="8" r="1.15" fill="currentColor" stroke="none" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.6L14.5 13.2H1.5z" />
      <path d="M8 6.6v3" />
      <circle cx="8" cy="11.4" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      <path d="M3.8 11.2h8.4c-.9-1-1.3-1.9-1.3-3.5C10.9 5 9.8 3.3 8 3.3S5.1 5 5.1 7.7c0 1.6-.4 2.5-1.3 3.5z" />
      <path d="M6.8 13.2a1.3 1.3 0 0 0 2.4 0" />
    </>
  ),
  pencil: (
    <>
      <path d="M11.3 2.6l2.1 2.1L6 12.1l-2.9.8.8-2.9z" />
      <path d="M9.8 4.1l2.1 2.1" />
    </>
  ),
  trash: (
    <>
      <path d="M3 4.6h10" />
      <path d="M6.4 4.4V3.2h3.2v1.2" />
      <path d="M4.6 4.8l.5 8.2h5.8l.5-8.2" />
      <path d="M6.7 7.2v3.6M9.3 7.2v3.6" />
    </>
  ),
  external: (
    <>
      <path d="M5 11L11.6 4.4" />
      <path d="M6.4 4.2h5.4v5.4" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M8 7.4v3.4" />
      <circle cx="8" cy="5.2" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  keyboard: (
    <>
      <rect x="1.8" y="4" width="12.4" height="8" rx="1.6" />
      <path d="M4.4 6.6h.01M7 6.6h.01M9.6 6.6h.01M12 6.6h.01M4.4 9.4h7.2" />
    </>
  ),
  broom: (
    <>
      <path d="M9.4 2.4L7.2 7.6" />
      <path d="M4.4 13.6c.4-2.6 1.3-4.8 2.8-6a2.6 2.6 0 0 1 3.4.4c1 1.2.9 3-.4 4.2-1.4 1.2-3.4 1.5-5.8 1.4z" />
    </>
  ),
  clipboard: (
    <>
      <rect x="3.2" y="3.2" width="9.6" height="10.8" rx="1.6" />
      <path d="M6 3.2V2.4h4v.8" />
      <path d="M5.8 7h4.4M5.8 9.6h3" />
    </>
  )
}

export function Icon({
  name,
  size = 15,
  className,
  style
}: {
  name: IconName
  size?: number
  className?: string
  style?: CSSProperties
}): ReactElement {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths[name]}
    </svg>
  )
}

/** The Weft mark: two strands woven across each other. */
export function WeftMark({ size = 16 }: { size?: number }): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M1.5 5.8C4 5.8 4 10.2 6.5 10.2S9 5.8 11.5 5.8 14 10.2 14.5 10.2" opacity="0.45" />
      <path d="M1.5 10.2C4 10.2 4 5.8 6.5 5.8S9 10.2 11.5 10.2 14 5.8 14.5 5.8" />
    </svg>
  )
}
