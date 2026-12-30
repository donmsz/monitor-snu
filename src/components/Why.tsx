import { ChevronDown } from 'lucide-react'

export function Why({ reasons, title = 'Dlaczego tak podpowiadam?' }: { reasons: string[]; title?: string }) {
  if (!reasons.length) return null
  return (
    <details className="group">
      <summary className="link list-none [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={18} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <ul className="grid gap-2 pb-2 text-mute">
        {reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </details>
  )
}
