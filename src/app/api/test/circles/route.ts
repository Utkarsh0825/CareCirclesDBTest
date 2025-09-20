import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function GET(_request: NextRequest) {
  try {
    console.log('=== TEST CIRCLES API CALLED ===')
    
    const adminSupabase = createAdminClient()
    
    // Get all circles
    const { data: circles, error: circlesError } = await adminSupabase
      .from('circles')
      .select('*')
      .order('created_at', { ascending: false })

    console.log('Circles fetch result:', { circles, error: circlesError })

    if (circlesError) {
      console.error('Circles fetch error:', circlesError)
      return NextResponse.json({ error: 'Failed to fetch circles', details: circlesError.message }, { status: 500 })
    }

    return NextResponse.json({ 
      success: true, 
      circles: circles || [],
      count: circles?.length || 0
    })

  } catch (error) {
    console.error('Error in test/circles API:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}