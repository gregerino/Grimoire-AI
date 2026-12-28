import { usePageTheme } from '@/lib/theme'
import { useAuthStore } from '@/stores/authStore'
import { RulebookLibrary } from '@/components/rulebook/RulebookLibrary'

export function RulebooksPage() {
  const user = useAuthStore((s) => s.user)
  usePageTheme('neutral')
  if (!user) return null

  return <RulebookLibrary userId={user.id} />
}
