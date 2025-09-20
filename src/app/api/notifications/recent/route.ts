import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    console.log('=== NOTIFICATIONS/RECENT API CALLED ===')
    
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    console.log('Auth user:', { user: user?.id, error: authError })
    
    if (authError || !user) {
      console.log('Error: User not authenticated')
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    // Get user profile to check role and circle
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('role, circle_id')
      .eq('id', user.id)
      .single()

    if (profileError || !userProfile?.circle_id) {
      console.error('Profile fetch error or no circle_id:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile or user not in a circle' }, { status: 500 })
    }

    // Get recent notifications for the user's circle
    const { data: notifications, error: notificationsError } = await adminSupabase
      .from('email_notifications')
      .select(`
        *,
        user:users!email_notifications_user_id_fkey(display_name, email)
      `)
      .eq('user.circle_id', userProfile.circle_id)
      .order('created_at', { ascending: false })
      .limit(10)

    console.log('Notifications fetch result:', { notifications, error: notificationsError })

    if (notificationsError) {
      console.error('Notifications fetch error:', notificationsError)
      return NextResponse.json({ error: 'Failed to fetch notifications', details: notificationsError.message }, { status: 500 })
    }

    return NextResponse.json({ 
      success: true, 
      notifications: notifications || []
    })
  } catch (error) {
    console.error('Error in notifications/recent API:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
