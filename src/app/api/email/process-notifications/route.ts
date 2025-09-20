import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

export async function POST(_request: Request) {
  try {
    const adminSupabase = createAdminClient()
    
    // Get all pending email notifications
    const { data: pendingNotifications, error: fetchError } = await adminSupabase
      .from('email_notifications')
      .select(`
        *,
        user:users!email_notifications_user_id_fkey(email, display_name)
      `)
      .eq('status', 'pending')
      .limit(50) // Process in batches

    if (fetchError) {
      console.error('Error fetching pending notifications:', fetchError)
      return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 })
    }

    if (!pendingNotifications || pendingNotifications.length === 0) {
      return NextResponse.json({ message: 'No pending notifications', processed: 0 })
    }

    const results = []
    
    for (const notification of pendingNotifications as Record<string, unknown>[]) {
      try {
        // Get user email
        const userEmail = Array.isArray(notification.user) ? (notification.user[0] as Record<string, unknown>)?.email : (notification.user as Record<string, unknown>)?.email
        
        if (!userEmail) {
          console.error('No email found for notification:', notification.id)
          continue
        }

        // Create professional HTML email content
        const htmlContent = createEmailHTML(notification)
        
        // Send email via SendGrid
        const emailResponse = await fetch('/api/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: userEmail,
            subject: notification.subject,
            content: htmlContent
          })
        })

        if (emailResponse.ok) {
          // Update notification status to sent
          await adminSupabase
            .from('email_notifications')
            .update({ 
              status: 'sent',
              sent_at: new Date().toISOString()
            })
            .eq('id', notification.id)

          results.push({ id: notification.id, status: 'sent' })
        } else {
          // Update notification status to failed
          await adminSupabase
            .from('email_notifications')
            .update({ status: 'failed' })
            .eq('id', notification.id)

          results.push({ id: notification.id, status: 'failed' })
        }
      } catch (error) {
        console.error('Error processing notification:', notification.id, error)
        
        // Update notification status to failed
        await adminSupabase
          .from('email_notifications')
          .update({ status: 'failed' })
          .eq('id', notification.id)

        results.push({ id: notification.id, status: 'failed' })
      }
    }

    return NextResponse.json({ 
      message: 'Notifications processed', 
      processed: results.length,
      results 
    })
  } catch (error) {
    console.error('Error processing email notifications:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

function createEmailHTML(notification: Record<string, unknown>): string {
  const baseHTML = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>CareCircle Notification</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <!-- Header -->
      <div style="background-color: #f0fdf4; padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
        <h1 style="color: #15803d; margin: 0; font-size: 24px;">🏥 CareCircle</h1>
        <p style="color: #374151; margin: 8px 0 0 0; font-size: 14px;">Support Network Alert</p>
      </div>
      
      <!-- Content -->
      <div style="background-color: #ffffff; padding: 30px 20px; border: 1px solid #e5e7eb;">
        <h2 style="color: #374151; font-size: 20px; margin-bottom: 16px;">${notification.subject}</h2>
        <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin-bottom: 24px;">
          <p style="color: #374151; font-size: 16px; line-height: 1.5; margin: 0;">${notification.content}</p>
        </div>
        <p style="color: #6b7280; font-size: 16px; line-height: 1.5; margin-bottom: 24px;">
          Please check your CareCircle dashboard for more details and consider reaching out with support.
        </p>
        
        <!-- Call to Action -->
        <div style="text-align: center; margin-bottom: 30px;">
          <a href="${process.env.NEXT_PUBLIC_APP_URL || 'https://care-circle-db-v2.vercel.app'}/dashboard" 
             style="background-color: #15803d; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;">
            View Dashboard
          </a>
        </div>
      </div>
      
      <!-- Footer -->
      <div style="background-color: #f9fafb; padding: 20px; text-align: center; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb;">
        <p style="color: #9ca3af; font-size: 12px; margin: 0 0 8px 0;">
          CareCircle - Supporting cancer patients and their families
        </p>
        <p style="color: #9ca3af; font-size: 12px; margin: 0;">
          Questions? Contact us at support@nblkconsulting.com
        </p>
      </div>
    </body>
    </html>
  `
  
  return baseHTML
}
