import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    // Get user profile
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError || !userProfile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
    }

    if (!userProfile.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get all data in parallel
    const [
      patientUpdatesResult,
      tasksResult,
      dashboardDataResult,
      inviteCodeResult,
      patientInfoResult,
      patientMoodResult,
      patientSymptomsResult,
      symptomsEntriesResult
    ] = await Promise.all([
      // Patient updates
      adminSupabase
        .from('patient_updates')
        .select(`
          id,
          message,
          mood_status,
          created_at,
          patient:users!patient_updates_patient_id_fkey(display_name, avatar_url)
        `)
        .eq('circle_id', userProfile.circle_id)
        .order('created_at', { ascending: false })
        .limit(1),

      // Tasks
      adminSupabase
        .from('tasks')
        .select(`
          id,
          title,
          task_date,
          start_time,
          end_time,
          claimed_slots,
          max_slots,
          location,
          task_claims(
            id,
            claimed_by,
            users!task_claims_claimed_by_fkey(display_name, avatar_url)
          )
        `)
        .eq('circle_id', userProfile.circle_id)
        .order('task_date', { ascending: true }),

      // Dashboard stats
      adminSupabase
        .from('users')
        .select('id')
        .eq('circle_id', userProfile.circle_id)
        .eq('is_active', true)
        .then(result => ({
          data: {
            superstars: result.data?.length || 0,
            updates: 0 // This would need a separate query for actual updates count
          },
          error: result.error
        })),

      // Invite code
      adminSupabase
        .from('circles')
        .select('invite_code')
        .eq('id', userProfile.circle_id)
        .single(),

      // Patient info (for caregivers)
      userProfile.role === 'caregiver' 
        ? adminSupabase
            .from('users')
            .select('display_name, role, avatar_url, zelle_id, zelle_qr_code')
            .eq('circle_id', userProfile.circle_id)
            .eq('role', 'patient')
            .single()
        : Promise.resolve({ data: null, error: null }),

      // Patient mood (for caregivers)
      userProfile.role === 'caregiver'
        ? adminSupabase
            .from('mood_entries')
            .select('*')
            .eq('circle_id', userProfile.circle_id)
            .order('created_at', { ascending: false })
            .limit(1)
        : Promise.resolve({ data: [], error: null }),

      // Patient symptoms (for caregivers)
      userProfile.role === 'caregiver'
        ? adminSupabase
            .from('symptom_entries')
            .select('*')
            .eq('circle_id', userProfile.circle_id)
            .order('created_at', { ascending: false })
            .limit(1)
        : Promise.resolve({ data: [], error: null }),

      // Current user's symptoms (for patients)
      userProfile.role === 'patient'
        ? adminSupabase
            .from('symptom_entries')
            .select('*')
            .eq('patient_id', user.id)
            .eq('entry_date', new Date().toISOString().split('T')[0])
        : Promise.resolve({ data: [], error: null })
    ])

    // Process results
    const latestUpdate = patientUpdatesResult.data?.[0] || null
    const tasks = tasksResult.data || []
    const dashboardData = dashboardDataResult.data || { superstars: 0, updates: 0 }
    const inviteCode = inviteCodeResult.data?.invite_code || ''
    const patientInfo = patientInfoResult.data
    const patientMood = patientMoodResult.data?.[0] || null
    const patientSymptoms = patientSymptomsResult.data?.[0] || null
    const symptomsEntries = symptomsEntriesResult.data || []

    // Filter today's tasks
    const today = new Date().toISOString().split('T')[0]
    const todayTasks = tasks.filter(task => task.task_date === today)

    return NextResponse.json({
      success: true,
      data: {
        userProfile,
        latestUpdate,
        tasks: todayTasks,
        dashboardData,
        inviteCode,
        patientInfo,
        patientMood,
        patientSymptoms,
        symptomsEntries
      }
    })

  } catch (error) {
    console.error('Error in consolidated dashboard API:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
