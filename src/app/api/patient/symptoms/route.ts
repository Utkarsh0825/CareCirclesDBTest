import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    console.log('=== PATIENT/SYMPTOMS API CALLED ===')
    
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

    // Only caregivers can access patient symptom data
    if (userProfile.role !== 'caregiver') {
      return NextResponse.json({ error: 'Only caregivers can access patient symptom data' }, { status: 403 })
    }

    // Get patient in the same circle
    const { data: patient, error: patientError } = await adminSupabase
      .from('users')
      .select('id, display_name')
      .eq('circle_id', userProfile.circle_id)
      .eq('role', 'patient')
      .single()

    if (patientError || !patient) {
      console.error('Patient fetch error:', patientError)
      return NextResponse.json({ error: 'No patient found in this circle' }, { status: 404 })
    }

    // Get latest symptom entry for the patient
    const { data: symptomEntry, error: symptomError } = await adminSupabase
      .from('symptom_entries')
      .select('*')
      .eq('patient_id', patient.id)
      .order('entry_date', { ascending: false })
      .limit(1)
      .single()

    console.log('Symptom fetch result:', { symptomEntry, error: symptomError })

    if (symptomError && symptomError.code !== 'PGRST116') { // PGRST116 = no rows returned
      console.error('Symptom fetch error:', symptomError)
      return NextResponse.json({ error: 'Failed to fetch symptom data', details: symptomError.message }, { status: 500 })
    }

    return NextResponse.json({ 
      success: true, 
      patient: {
        id: patient.id,
        display_name: patient.display_name
      },
      symptoms: symptomEntry || null
    })
  } catch (error) {
    console.error('Error in patient/symptoms API:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
