import { handleSchedule } from '@vercel/schedules'
import { supabaseAdmin } from '../server/lib/supabase-admin'

// Supabase pauses free projects after about a week of low database activity,
// which takes login and everything else down. A few small reads per day
// (see "schedules" in vercel.json) keep the project active.
export const POST = handleSchedule(async () => {
  const { error } = await supabaseAdmin.from('campaigns').select('id').limit(1)
  // Throw so the run shows up as failed in Vercel's schedule history.
  if (error) throw new Error(`Supabase keepalive failed: ${error.message}`)
  console.log('Supabase keepalive ok')
})
