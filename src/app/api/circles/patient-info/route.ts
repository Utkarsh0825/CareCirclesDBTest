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

    // Get user's circle_id
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('circle_id')
      .eq('id', user.id)
      .single()

    if (profileError || !userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get the patient (creator) of the circle
    const { data: patient, error: patientError } = await adminSupabase
      .from('users')
      .select('display_name, role')
      .eq('circle_id', userProfile.circle_id)
      .eq('role', 'patient')
      .single()

    if (patientError || !patient) {
      return NextResponse.json({ error: 'Patient not found in circle' }, { status: 404 })
    }
    return NextResponse.json({ success: true, patient })
  } catch (error) {
    console.error('Error fetching patient info:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
