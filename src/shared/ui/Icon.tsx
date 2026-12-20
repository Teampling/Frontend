const paths = {
  "down": "M6 9l6 6 6-6",
  "back": "M20 12H4m7 7-7-7 7-7",
  "right": "M9 5l7 7-7 7",
  "left": "M15 5l-7 7 7 7",
  "plus": "M5 12h14M12 5v14",
  "search": "M16.4 16.4l4.5 4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  "bell": "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20c1 2 3 2 4 0",
  "person": "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
  "cal": "M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3M7 3v4m10-4v4M3 10h18",
  "star": "M12 2l3 6.4 7 .9-5.2 5 1.5 7L12 18l-6.3 3.3 1.5-7-5.2-5 7-.9z",
  "chat": "M12 3a9 8 0 1 1-4 15.2L3.5 20l1.3-4.2A9 8 0 0 1 12 3z",
  "clip": "M8 13l7-7a2.5 2.5 0 0 1 3.5 3.5l-9 9A4.3 4.3 0 0 1 3.4 12.4l9-9A6.2 6.2 0 0 1 21 12l-9.5 9.5",
  "filter": "M3 6h8m4 0h6M3 17h3m4 0h11M15 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  "board": "M3 4h7v15H3zM14 4h7v10h-7z",
  "list": "M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
  "folder": "M2 7q0-3 3-3h5l2 3h7q3 0 3 3v7q0 3-3 3H5q-3 0-3-3z",
  "check": "M4 12l5 5 11-11",
  "send": "M3 11 21 3l-8 18-2-8zm8 2L21 3",
  "addperson": "M15 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2m10-15a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 7v7m-3.5-3.5h7",
  "pin": "M13 2l9 9m-12-6 9 9M5 12l7 7m-9 2 6-6M5 12l4-2 4-6m-1 15 2-4 6-4",
  "arrow": "M4 12h16m-6-6 6 6-6 6",
  "up": "M12 20V4m-6 6 6-6 6 6",
  "more": "M5 12h.2m6.6 0h.2m6.7 0h.2",
  "task": "M20 13v5q0 3-3 3H6q-3 0-3-3V7q0-3 3-3h8M9 11l4 4 8-10",
  "grid": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "home": "M3 10l9-8 9 8v10h-6v-7H9v7H3z",
  "edit": "M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3",
  "close": "M6 6l12 12M18 6 6 18",
  "open": "M6 18 18 6M7 6h11v11"
} as const

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth={name === 'more' ? 3.8 : 1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

export function Brand() {
  return <span className="studio-brand"><img src="/mark.svg" alt="" width="34" height="32" />팀플링</span>
}
