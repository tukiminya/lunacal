export function RecommendedCornerMark({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={className}>
      <polygon points="0,0 10,0 10,10" fill="#CA0003" />
    </svg>
  )
}
