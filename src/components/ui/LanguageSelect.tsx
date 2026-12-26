import { useLanguageStore, useTr, type UiLanguage } from '@/lib/i18n'

export function LanguageSelect({ className = '' }: { className?: string }) {
  const tr = useTr()
  const { language, setLanguage } = useLanguageStore()
  return (
    <select
      value={language}
      onChange={(e) => setLanguage(e.target.value as UiLanguage)}
      aria-label={tr('Språk i menyer', 'Menu language')}
      className={`rounded-md border border-navy bg-dark-navy px-2 py-1.5 text-sm text-parchment focus-ring ${className}`}
    >
      <option value="sv">Svenska</option>
      <option value="en">English</option>
    </select>
  )
}
