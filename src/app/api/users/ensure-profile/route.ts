import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(_request: NextRequest) {
  try {
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    // Check if user profile already exists
    const { data: existingProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('id')
      .eq('id', user.id)
      .single()

    if (profileError && profileError.code !== 'PGRST116') {
      console.error('Profile check error:', profileError)
      return NextResponse.json({ error: 'Failed to check user profile' }, { status: 500 })
    }

    // If profile exists, return success
    if (existingProfile) {
      return NextResponse.json({ success: true, message: 'Profile already exists' })
    }

    // Create minimal profile for authenticated user without profile
    const { error: insertError } = await adminSupabase
      .from('users')
      .insert({
        id: user.id,
        email: user.email || '',
        display_name: user.email?.split('@')[0] || 'User',
        role: 'caregiver', // Default to caregiver, can be updated later
        email_opt_in: true,
        is_active: true,
      })

    if (insertError) {
      console.error('Profile creation error:', insertError)
      return NextResponse.json({ error: 'Failed to create user profile', details: insertError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, message: 'Profile created successfully' })

  } catch (error) {
    console.error('Error ensuring profile:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}