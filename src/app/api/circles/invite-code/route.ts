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

    // Get user's circle_id using admin client
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('circle_id')
      .eq('id', user.id)
      .single()

    if (profileError) {
      console.error('Profile fetch error:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get circle invite code using admin client
    const { data: circle, error: circleError } = await adminSupabase
      .from('circles')
      .select('invite_code')
      .eq('id', userProfile.circle_id)
      .single()

    if (circleError) {
      console.error('Circle fetch error:', circleError)
      return NextResponse.json({ error: 'Failed to fetch circle data' }, { status: 500 })
    }

    return NextResponse.json({ 
      success: true, 
      invite_code: circle?.invite_code || ""
    })

  } catch (error) {
    console.error('Error fetching invite code:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}