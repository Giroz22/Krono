import { useState } from 'react'
import { applyTheme, readTheme, type Theme } from '@/lib/theme'

const options: { value: Theme; label: string; title: string }[] = [
  { value: 'dark', label: 'Noche', title: 'Apariencia de noche, con luz neón' },
  { value: 'light', label: 'Día', title: 'Apariencia exterior, alto contraste y sin brillos' },
]

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  function choose(next: Theme) {
    setTheme(next)
    applyTheme(next)
  }

  return (
    <div role="group" aria-label="Apariencia" className="segmented">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.title}
          aria-pressed={theme === option.value}
          onClick={() => choose(option.value)}
          className="segmented-item"
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
