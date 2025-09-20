import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(request: NextRequest) {
  try {
    const adminSupabase = createAdminClient()

    // Get tasks that are due tomorrow
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const tomorrowStr = tomorrow.toISOString().split('T')[0]

    const { data: tasks, error: tasksError } = await adminSupabase
      .from('tasks')
      .select(`
        *,
        task_claims(
          id,
          claimed_by,
          claimed_at,
          users!task_claims_claimed_by_fkey(display_name, email)
        ),
        created_by_user:users!tasks_created_by_fkey(display_name, email)
      `)
      .eq('task_date', tomorrowStr)
      .eq('status', 'active')

    if (tasksError) {
      return NextResponse.json({ error: 'Failed to fetch tasks' }, { status: 500 })
    }

    if (!tasks || tasks.length === 0) {
      return NextResponse.json({ 
        success: true, 
        message: 'No tasks due tomorrow',
        reminders_sent: 0
      })
    }

    let remindersSent = 0

    for (const task of tasks) {
      try {
        // Get all circle members
        const { data: circleMembers, error: membersError } = await adminSupabase
          .from('users')
          .select('display_name, email, role')
          .eq('circle_id', task.circle_id)
          .eq('is_active', true)

        if (membersError || !circleMembers) continue

        const patient = circleMembers.find(member => member.role === 'patient')
        const claimedCaregivers = task.task_claims || []

        // Send reminder to patient
        if (patient) {
          const patientEmailContent = `
            <h2>Task Reminder - Tomorrow</h2>
            <p>Hello ${patient.display_name},</p>
            <p>This is a reminder that you have a task scheduled for tomorrow:</p>
            <p><strong>Task:</strong> "${task.title}"</p>
            <p><strong>Date:</strong> ${new Date(task.task_date).toLocaleDateString()}</p>
            ${task.start_time ? `<p><strong>Time:</strong> ${task.start_time}${task.end_time ? ` - ${task.end_time}` : ''}</p>` : ''}
            ${task.location ? `<p><strong>Location:</strong> ${task.location}</p>` : ''}
            <p><strong>Claimed by:</strong> ${claimedCaregivers.length} caregiver(s)</p>
            ${claimedCaregivers.length > 0 ? '<p><strong>Caregivers:</strong><ul>' + claimedCaregivers.map((claim: Record<string, unknown>) => `<li>${(claim.users as Record<string, unknown>)?.display_name || 'Unknown'}</li>`).join('') + '</ul></p>' : ''}
            <p>You can view all task details in your CareCircle dashboard.</p>
            <p>Best regards,<br>CareCircle Team</p>
          `

          await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/email/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: patient.email,
              subject: `Task Reminder: ${task.title} - Tomorrow`,
              content: patientEmailContent
            })
          })
          remindersSent++
        }

        // Send reminder to claimed caregivers
        for (const claim of claimedCaregivers) {
          const caregiver = claim.users
          if (caregiver) {
            const caregiverEmailContent = `
              <h2>Task Reminder - Tomorrow</h2>
              <p>Hello ${caregiver.display_name},</p>
              <p>This is a reminder that you have claimed a task scheduled for tomorrow:</p>
              <p><strong>Task:</strong> "${task.title}"</p>
              <p><strong>Date:</strong> ${new Date(task.task_date).toLocaleDateString()}</p>
              ${task.start_time ? `<p><strong>Time:</strong> ${task.start_time}${task.end_time ? ` - ${task.end_time}` : ''}</p>` : ''}
              ${task.location ? `<p><strong>Location:</strong> ${task.location}</p>` : ''}
              <p><strong>Patient:</strong> ${patient?.display_name || 'Unknown'}</p>
              <p>Please make sure you're prepared for this task.</p>
              <p>You can view all task details in your CareCircle dashboard.</p>
              <p>Best regards,<br>CareCircle Team</p>
            `

            await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/email/send`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: caregiver.email,
                subject: `Task Reminder: ${task.title} - Tomorrow`,
                content: caregiverEmailContent
              })
            })
            remindersSent++
          }
        }

        // Send reminder to unclaimed caregivers (if task is not fully claimed)
        if (claimedCaregivers.length < task.max_slots) {
          const unclaimedCaregivers = circleMembers.filter(member => 
            member.role === 'caregiver' && 
            !claimedCaregivers.some((claim: Record<string, unknown>) => claim.user_id === member.email)
          )

          for (const caregiver of unclaimedCaregivers) {
            const caregiverEmailContent = `
              <h2>Task Reminder - Available Tomorrow</h2>
              <p>Hello ${caregiver.display_name},</p>
              <p>This is a reminder that there's a task available for tomorrow that you haven't claimed yet:</p>
              <p><strong>Task:</strong> "${task.title}"</p>
              <p><strong>Date:</strong> ${new Date(task.task_date).toLocaleDateString()}</p>
              ${task.start_time ? `<p><strong>Time:</strong> ${task.start_time}${task.end_time ? ` - ${task.end_time}` : ''}</p>` : ''}
              ${task.location ? `<p><strong>Location:</strong> ${task.location}</p>` : ''}
              <p><strong>Patient:</strong> ${patient?.display_name || 'Unknown'}</p>
              <p><strong>Available slots:</strong> ${task.max_slots - claimedCaregivers.length} of ${task.max_slots}</p>
              <p>You can claim this task in your CareCircle dashboard.</p>
              <p>Best regards,<br>CareCircle Team</p>
            `

            await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/email/send`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: caregiver.email,
                subject: `Available Task: ${task.title} - Tomorrow`,
                content: caregiverEmailContent
              })
            })
            remindersSent++
          }
        }

      } catch (taskError) {
        console.error(`Error sending reminders for task ${task.id}:`, taskError)
        // Continue with other tasks
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Reminders sent for ${tasks.length} tasks`,
      reminders_sent: remindersSent
    })

  } catch (error) {
    console.error('Error sending task reminders:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
