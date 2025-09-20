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

    // Get patient info using admin client
    const { data: patient, error: patientError } = await adminSupabase
      .from('users')
      .select('id, display_name, avatar_url')
      .eq('circle_id', userProfile.circle_id)
      .eq('role', 'patient')
      .single()

    if (patientError) {
      console.error('Patient fetch error:', patientError)
      return NextResponse.json({ error: 'Failed to fetch patient info' }, { status: 500 })
    }

    return NextResponse.json({ success: true, patient })
  } catch (error) {
    console.error('Error fetching patient info:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}