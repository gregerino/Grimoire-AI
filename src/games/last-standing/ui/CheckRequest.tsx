import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useTr } from '@/lib/i18n'
import type { CheckRequestProps } from '../../ui'
import { checkRequest } from '../check-request'
import { SKILL_NAMES, SKILLS, type SkillId } from '../data'

const FIELD = 'h-11 rounded-md border border-navy bg-dark-navy px-3 text-base text-parchment placeholder-mist focus-ring'

/** The player picks a skill. The game master sets the difficulty and the roll card follows. */
export function CheckRequest({ busy, ask }: CheckRequestProps) {
  const tr = useTr()
  const [skill, setSkill] = useState<SkillId>('instinct')
  const [what, setWhat] = useState('')

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      aria-label={tr('Begär ett slag', 'Ask for a check')}
      onSubmit={(e) => { e.preventDefault(); if (!busy) ask(tr(...checkRequest(skill, what))) }}
    >
      <select value={skill} onChange={(e) => setSkill(e.target.value as SkillId)} aria-label={tr('Färdighet', 'Skill')} className={FIELD}>
        {SKILLS.map((id) => <option key={id} value={id}>{tr(...SKILL_NAMES[id])}</option>)}
      </select>
      <input
        value={what} onChange={(e) => setWhat(e.target.value)} maxLength={300}
        aria-label={tr('Vad försöker du göra?', 'What are you trying to do?')} placeholder={tr('Vad försöker du göra?', 'What are you trying to do?')}
        className={`${FIELD} min-w-0 flex-1 basis-48`}
      />
      <Button type="submit" size="sm" variant="outline" disabled={busy}>{tr('Begär slag', 'Ask for a check')}</Button>
    </form>
  )
}
