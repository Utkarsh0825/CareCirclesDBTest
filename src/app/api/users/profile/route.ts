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

    // Get user profile using admin client
    const { data: userProfile, error: profileError } = await adminSupabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError) {
      return NextResponse.json({ error: 'Failed to fetch user profile' }, { status: 500 })
    }

    return NextResponse.json({ success: true, user: userProfile })
  } catch (error) {
    console.error('Error fetching user profile:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient()
    const adminSupabase = createAdminClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user) {
      return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })
    }

    const body = await request.json()
    const { display_name, email_opt_in, avatar_url, zelle_id, zelle_qr_code } = body

    console.log('Updating user profile:', { 
      userId: user.id, 
      display_name, 
      email_opt_in, 
      avatar_url, 
      zelle_id, 
      zelle_qr_code 
    })

    // Update user profile using admin client
    const { data: updatedProfile, error: updateError } = await adminSupabase
      .from('users')
      .update({
        display_name: display_name?.trim() || null,
        email_opt_in: email_opt_in,
        avatar_url: avatar_url || null,
        zelle_id: zelle_id?.trim() || null,
        zelle_qr_code: zelle_qr_code || null
      })
      .eq('id', user.id)
      .select('*')
      .single()

    console.log('Profile update result:', { updatedProfile, updateError })

    if (updateError) {
      console.error('Error updating user profile:', updateError)
      return NextResponse.json({ error: 'Failed to update profile', details: updateError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, user: updatedProfile })
  } catch (error) {
    console.error('Error updating user profile:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}