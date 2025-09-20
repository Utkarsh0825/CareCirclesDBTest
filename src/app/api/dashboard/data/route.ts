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

    // Get user profile using admin client
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError) {
      console.error('Profile fetch error:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get dashboard data using admin client
    const [
      { data: caregivers, error: caregiversError },
      { data: patientUpdates, error: updatesError },
      { data: tasks, error: tasksError },
      { data: gifts, error: giftsError }
    ] = await Promise.all([
      adminSupabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('circle_id', userProfile.circle_id)
        .eq('role', 'caregiver'),
      adminSupabase
        .from('patient_updates')
        .select('*', { count: 'exact', head: true })
        .eq('circle_id', userProfile.circle_id),
      adminSupabase
        .from('tasks')
        .select('*', { count: 'exact', head: true })
        .eq('circle_id', userProfile.circle_id),
      adminSupabase
        .from('gifts')
        .select('*', { count: 'exact', head: true })
        .eq('circle_id', userProfile.circle_id)
    ])

    if (caregiversError) {
      console.error('Caregivers fetch error:', caregiversError)
    }
    if (updatesError) {
      console.error('Updates fetch error:', updatesError)
    }
    if (tasksError) {
      console.error('Tasks fetch error:', tasksError)
    }
    if (giftsError) {
      console.error('Gifts fetch error:', giftsError)
    }

    return NextResponse.json({
      success: true,
      data: {
        caregiversCount: caregivers?.length || 0,
        updatesCount: patientUpdates?.length || 0,
        tasksCount: tasks?.length || 0,
        giftsCount: gifts?.length || 0,
        userProfile
      }
    })

  } catch (error) {
    console.error('Error fetching dashboard data:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}