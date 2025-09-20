import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    console.log('=== TASKS/GET API CALLED ===')
    
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    console.log('Auth user:', { user: user?.id, error: authError })
    
    if (authError || !user) {
      console.log('Error: User not authenticated')
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    // Get user's circle_id using admin client
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('circle_id, role')
      .eq('id', user.id)
      .single()

    console.log('Profile fetch result:', { userProfile, error: profileError })

    if (profileError) {
      console.error('Profile fetch error:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get tasks using admin client with proper join syntax
    console.log('Fetching tasks for circle:', userProfile.circle_id)
    const { data: tasks, error: tasksError } = await adminSupabase
      .from('tasks')
      .select(`
        *,
        task_claims(
          id,
          claimed_by,
          claimed_at,
          user:users!task_claims_claimed_by_fkey(
            display_name
          )
        )
      `)
      .eq('circle_id', userProfile.circle_id)
      .order('task_date', { ascending: true })

    console.log('Tasks fetch result:', { tasks, error: tasksError })

    if (tasksError) {
      console.error('Tasks fetch error:', tasksError)
      return NextResponse.json({ error: 'Failed to fetch tasks', details: tasksError.message }, { status: 500 })
    }

    console.log('=== TASKS FETCHED SUCCESSFULLY ===')
    return NextResponse.json({ success: true, tasks: tasks || [] })

  } catch (error) {
    console.error('Error fetching tasks:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}