import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(request: NextRequest) {
  try {
    const { userId, email, displayName, role, circleId } = await request.json()

    if (!userId || !email || !displayName || !role) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    // Get the current user to verify authentication
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user || user.id !== userId) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    // Create user profile using admin client
    const { error: profileError } = await adminSupabase
      .from('users')
      .insert({
        id: userId,
        email: email,
        display_name: displayName,
        role: role,
        circle_id: circleId,
        email_opt_in: true,
        is_active: true,
      })

    if (profileError) {
      console.error('Profile creation error:', profileError)
      console.error('Profile creation data:', { userId, email, displayName, role, circleId })
      return NextResponse.json({ error: 'Failed to create profile', details: profileError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })

  } catch (error) {
    console.error('Error creating user profile:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
