import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { applyTheme, readTheme, type Theme } from '@/lib/theme'

const options: {
  value: Theme
  label: string
  title: string
  Icon: typeof Moon
}[] = [
  { value: 'dark', label: 'Noche', title: 'Apariencia de noche, con luz neón', Icon: Moon },
  { value: 'light', label: 'Día', title: 'Apariencia exterior, alto contraste y sin brillos', Icon: Sun },
]

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  function choose(next: Theme) {
    setTheme(next)
    applyTheme(next)
  }

  return (
    <div role="group" aria-label="Apariencia" className="segmented">
      {options.map(({ value, label, title, Icon }) => (
        <button
          key={value}
          type="button"
          title={title}
          aria-pressed={theme === value}
          onClick={() => choose(value)}
          className="segmented-item"
        >
          <Icon aria-hidden className="icon" size={16} />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </div>
  )
}
