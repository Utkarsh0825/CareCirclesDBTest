import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { generateInviteCode } from '@/lib/utils'

export async function GET() {
  try {
    const supabase = await createClient()
    
    // Test generateInviteCode
    const testCode = generateInviteCode()
    
    // Test database connection
    const { data: circles, error } = await supabase
      .from('circles')
      .select('*')
      .limit(5)
    
    return NextResponse.json({ 
      success: true,
      testCode,
      codeLength: testCode.length,
      circles: circles || [],
      error: error?.message || null
    })
  } catch (error) {
    return NextResponse.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }, { status: 500 })
  }
}
