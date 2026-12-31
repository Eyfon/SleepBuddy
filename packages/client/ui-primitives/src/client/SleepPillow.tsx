/** SleepBuddy's pillow, expressed in the same coordinates in every surface. */
export function SleepPillow({ face = 'working', size = 32, tile = false }: {
  face?: 'idle' | 'working' | 'done'
  size?: number
  tile?: boolean
}) {
  const body = 'M25 29C48 15 81 9 109 16C132 0 139 12 131 38C137 47 138 55 136 65C153 87 144 100 124 91C103 105 67 111 39 105C15 122 8 111 15 83C11 75 10 66 12 57C-5 34 2 20 25 29Z'
  return (
    <svg width={size} height={size} viewBox={tile ? '0 0 176 176' : '0 0 148 134'} aria-hidden="true" focusable="false">
      {tile && <rect width="176" height="176" rx="42" fill="#FFDA63" />}
      <g transform={tile ? 'translate(14 24)' : 'translate(0 2)'}>
        <path d={body} transform="translate(0 9)" fill="#C18629" />
        <path d={body} fill="#292427" stroke={tile ? 'none' : 'var(--sb-pillow-edge, none)'} strokeWidth="2.8" />
        <g fill="none" stroke="#FFF4D3" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
          {face === 'working' && <><path d="M42 46L65 62L48 82" stroke="#FFF4D3"/><path d="M84 77L107 73" stroke="#FFDA63"/></>}
          {face === 'idle' && <path d="M36 63Q48 80 61 60M89 55Q102 72 113 51" />}
          {face === 'done' && <path d="M36 74L47 59L61 70M89 65L99 50L113 60" />}
        </g>
      </g>
    </svg>
  )
}
