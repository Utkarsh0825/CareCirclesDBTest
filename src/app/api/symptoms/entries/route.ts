import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    console.log('=== SYMPTOMS/ENTRIES API CALLED ===')
    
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

    // Get today's date
    const today = new Date().toISOString().split('T')[0]
    console.log('Fetching symptom entries for date:', today)

    // Get symptom entries using admin client
    const { data: entries, error: entriesError } = await adminSupabase
      .from('symptom_entries')
      .select('*')
      .eq('patient_id', user.id)
      .eq('entry_date', today)

    console.log('Symptom entries fetch result:', { entries, error: entriesError })

    if (entriesError) {
      console.error('Symptom entries fetch error:', entriesError)
      return NextResponse.json({ error: 'Failed to fetch symptom entries', details: entriesError.message }, { status: 500 })
    }

    console.log('=== SYMPTOM ENTRIES FETCHED SUCCESSFULLY ===')
    return NextResponse.json({ success: true, entries: entries || [] })

  } catch (error) {
    console.error('Error fetching symptom entries:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
