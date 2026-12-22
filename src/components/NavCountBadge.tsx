// The waiting count beside a sidebar link: a circle for a single digit, a pill
// past that. Red on the green sidebar clashed and was hard to read, so it is a
// plain white pill with green digits there, and flips to solid green with white
// digits on the active (white) row — always the sidebar's own two colours.
export default function NavCountBadge({ count, active, label }: {
  count: number
  active?: boolean
  label: string
}) {
  if (count <= 0) return null
  return (
    <span
      aria-label={label}
      className={`ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold leading-none tabular-nums ${
        active
          ? 'bg-clay-600 text-white'
          : 'bg-white text-clay-700'
      }`}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
