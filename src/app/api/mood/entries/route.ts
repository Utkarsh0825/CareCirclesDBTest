import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    const { mood, notes } = await request.json()

    if (!mood) {
      return NextResponse.json({ error: 'Mood is required' }, { status: 400 })
    }

    // Get user's circle_id using admin client
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('circle_id, role')
      .eq('id', user.id)
      .single()

    if (profileError) {
      console.error('Profile fetch error:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Insert mood entry using admin client
    const { data: moodEntry, error: insertError } = await adminSupabase
      .from('mood_entries')
      .insert({
        circle_id: userProfile.circle_id,
        patient_id: user.id,
        status: mood,
      })
      .select()
      .single()

    if (insertError) {
      console.error('Mood entry creation error:', insertError)
      return NextResponse.json({ error: 'Failed to create mood entry', details: insertError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, moodEntry })

  } catch (error) {
    console.error('Error creating mood entry:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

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
      console.error('Profile fetch error:', profileError)
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    if (!userProfile?.circle_id) {
      return NextResponse.json({ error: 'User not in a circle' }, { status: 404 })
    }

    // Get mood entries using admin client
    const { data: moodEntries, error: fetchError } = await adminSupabase
      .from('mood_entries')
      .select('*')
      .eq('circle_id', userProfile.circle_id)
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('Mood entries fetch error:', fetchError)
      return NextResponse.json({ error: 'Failed to fetch mood entries', details: fetchError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, moodEntries })

  } catch (error) {
    console.error('Error fetching mood entries:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}