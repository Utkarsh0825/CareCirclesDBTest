"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Bell, Mail, Settings, CheckCircle, AlertCircle, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { format } from 'date-fns'


import { useToast } from '@/hooks/use-toast'
interface NotificationSettings {
  email_opt_in: boolean
  bad_day_alerts: boolean
  task_reminders: boolean
  update_notifications: boolean
  gift_notifications: boolean
}

interface NotificationHistory {
  id: string
  type: 'bad_day' | 'task_reminder' | 'update' | 'gift' | 'system'
  title: string
  message: string
  sent_at: string
  status: 'sent' | 'failed' | 'pending'
  recipient_email: string
}

export default function NotificationsPage() {
  const { toast } = useToast()

  const [settings, setSettings] = useState<NotificationSettings>({
    email_opt_in: true,
    bad_day_alerts: true,
    task_reminders: true,
    update_notifications: true,
    gift_notifications: true
  })
  const [history, setHistory] = useState<NotificationHistory[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        if (!authUser) return

        const { data: userProfile } = await supabase
          .from('users')
          .select('*')
          .eq('id', authUser.id)
          .single()

        if (!userProfile || !(userProfile as Record<string, unknown>).circle_id) return

        setUser(userProfile)
        setSettings({
          email_opt_in: Boolean((userProfile as Record<string, unknown>).email_opt_in) ?? true,
          bad_day_alerts: Boolean((userProfile as Record<string, unknown>).email_opt_in) ?? true,
          task_reminders: Boolean((userProfile as Record<string, unknown>).email_opt_in) ?? true,
          update_notifications: Boolean((userProfile as Record<string, unknown>).email_opt_in) ?? true,
          gift_notifications: Boolean((userProfile as Record<string, unknown>).email_opt_in) ?? true
        })

        // Get notification history (last 30 days)
        const thirtyDaysAgo = new Date()
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

        const { data: historyData } = await supabase
          .from('email_notifications')
          .select('*')
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .gte('created_at', thirtyDaysAgo.toISOString())
          .order('created_at', { ascending: false })
          .limit(50)

        if (historyData) {
          setHistory(historyData)
        }
      } catch (error) {
        console.error('Error fetching notification data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [supabase])

  const handleSettingChange = async (key: keyof NotificationSettings, value: boolean) => {
    if (!user?.id) return

    setSaving(true)
    try {
      const { error } = await (supabase as unknown as {
        from: (table: string) => {
          update: (data: Record<string, unknown>) => {
            eq: (column: string, value: string) => Promise<{ error: unknown }>
          }
        }
      })
        .from('users')
        .update({ 
          email_opt_in: key === 'email_opt_in' ? value : settings.email_opt_in,
          [key]: value 
        } as Record<string, unknown>)
        .eq('id', user.id)

      if (error) throw error

      setSettings(prev => ({ ...prev, [key]: value }))
    } catch (error) {
      console.error('Error updating notification settings:', error)
      toast({
          title: "Error", 
          description: "Failed to update settings",
          variant: "destructive"
        })
    } finally {
      setSaving(false)
    }
  }

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'bad_day': return <AlertCircle className="h-4 w-4 text-red-500" />
      case 'task_reminder': return <Clock className="h-4 w-4 text-blue-500" />
      case 'update': return <Bell className="h-4 w-4 text-green-500" />
      case 'gift': return <Mail className="h-4 w-4 text-purple-500" />
      default: return <Bell className="h-4 w-4 text-gray-500" />
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'sent': return <Badge variant="default" className="bg-green-100 text-green-800">Sent</Badge>
      case 'failed': return <Badge variant="destructive">Failed</Badge>
      case 'pending': return <Badge variant="secondary">Pending</Badge>
      default: return <Badge variant="outline">Unknown</Badge>
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading notifications...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Notifications</h1>
          <p className="text-muted-foreground">
            Manage your email notification preferences
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard">← Back to Dashboard</Link>
        </Button>
      </div>

      {/* Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Notification Settings
          </CardTitle>
          <CardDescription>
            Choose which notifications you want to receive
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Master Toggle */}
          <div className="flex items-center justify-between p-4 border rounded-lg">
            <div className="space-y-1">
              <Label htmlFor="email-opt-in" className="text-base font-medium">
                Email Notifications
              </Label>
              <p className="text-sm text-muted-foreground">
                Receive email notifications from your care circle
              </p>
            </div>
            <Switch
              id="email-opt-in"
              checked={settings.email_opt_in}
              onCheckedChange={(checked) => handleSettingChange('email_opt_in', checked)}
              disabled={saving}
            />
          </div>

          {/* Individual Settings */}
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="space-y-1">
                <Label htmlFor="bad-day-alerts" className="text-base font-medium">
                  Bad Day Alerts
                </Label>
                <p className="text-sm text-muted-foreground">
                  Get notified when the patient has a tough day
                </p>
              </div>
              <Switch
                id="bad-day-alerts"
                checked={settings.bad_day_alerts}
                onCheckedChange={(checked) => handleSettingChange('bad_day_alerts', checked)}
                disabled={saving || !settings.email_opt_in}
              />
            </div>

            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="space-y-1">
                <Label htmlFor="task-reminders" className="text-base font-medium">
                  Task Reminders
                </Label>
                <p className="text-sm text-muted-foreground">
                  Reminders for tasks you&apos;ve claimed
                </p>
              </div>
              <Switch
                id="task-reminders"
                checked={settings.task_reminders}
                onCheckedChange={(checked) => handleSettingChange('task_reminders', checked)}
                disabled={saving || !settings.email_opt_in}
              />
            </div>

            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="space-y-1">
                <Label htmlFor="update-notifications" className="text-base font-medium">
                  Update Notifications
                </Label>
                <p className="text-sm text-muted-foreground">
                  Notifications for new patient updates
                </p>
              </div>
              <Switch
                id="update-notifications"
                checked={settings.update_notifications}
                onCheckedChange={(checked) => handleSettingChange('update_notifications', checked)}
                disabled={saving || !settings.email_opt_in}
              />
            </div>

            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="space-y-1">
                <Label htmlFor="gift-notifications" className="text-base font-medium">
                  Gift Notifications
                </Label>
                <p className="text-sm text-muted-foreground">
                  Notifications for gifts and donations
                </p>
              </div>
              <Switch
                id="gift-notifications"
                checked={settings.gift_notifications}
                onCheckedChange={(checked) => handleSettingChange('gift_notifications', checked)}
                disabled={saving || !settings.email_opt_in}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notification History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Recent Notifications
          </CardTitle>
          <CardDescription>
            History of notifications sent to your care circle (last 30 days)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history.length > 0 ? (
            <div className="space-y-4">
              {history.map((notification) => (
                <div key={notification.id} className="flex items-start space-x-4 p-4 border rounded-lg">
                  <div className="flex-shrink-0 mt-1">
                    {getNotificationIcon(notification.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium truncate">
                        {notification.title}
                      </h3>
                      <div className="flex items-center space-x-2">
                        {getStatusBadge(notification.status)}
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(notification.sent_at), 'MMM d, h:mm a')}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {notification.message}
                    </p>
                    <p className="text-xs text-muted-foreground mt-2">
                      To: {notification.recipient_email}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Mail className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No Notifications Yet</h3>
              <p className="text-muted-foreground">
                Notifications will appear here when they are sent to your care circle
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
