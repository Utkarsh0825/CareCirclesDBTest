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
      .select('circle_id, role')
      .eq('id', user.id)
      .single()

    if (profileError) {
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get chemo treatments using admin client
    const { data: treatments, error: treatmentsError } = await adminSupabase
      .from('chemo_treatments')
      .select('*')
      .eq('circle_id', userProfile.circle_id)
      .order('start_date', { ascending: false })

    if (treatmentsError) {
      return NextResponse.json({ error: 'Failed to fetch chemo treatments', details: treatmentsError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, treatments: treatments || [] })

  } catch (error) {
    console.error('Error fetching chemo treatments:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
