"use client"

import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Settings, Bell, User, Shield, LogOut, Moon, Sun, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import { useColorTheme } from '@/components/color-theme-provider'
import { AvatarSelector } from '@/components/avatar-selector'
import Link from 'next/link'


import { useToast } from '@/hooks/use-toast'
export default function SettingsPage() {
  const { toast } = useToast()

  const [user, setUser] = useState<{ 
    id: string
    display_name: string
    role: string
    circle_id: string
    email_opt_in: boolean
    avatar_url?: string
    email?: string
    zelle_id?: string
    zelle_qr_code?: string
  } | null>(null)
  const [userName, setUserName] = useState('')
  const [emailNotifications, setEmailNotifications] = useState(true)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [zelleId, setZelleId] = useState('')
  const [zelleQrCode, setZelleQrCode] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [mounted, setMounted] = useState(false)
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const { colorTheme, setColorTheme } = useColorTheme()
  const supabase = createClient()

  const handleColorSchemeChange = (scheme: string) => {
    setColorTheme(scheme as 'forest-serenity' | 'warm-sunset' | 'ocean-calm' | 'lavender-dreams' | 'rose-garden' | 'golden-hour')
  }

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        if (!authUser) return

        const { data: userProfile } = await supabase
          .from('users')
          .select('*')
          .eq('id', authUser.id)
          .single()

        if (userProfile) {
          setUser(userProfile)
          setUserName((userProfile as Record<string, unknown>).display_name as string || '')
          setEmailNotifications((userProfile as Record<string, unknown>).email_opt_in as boolean ?? true)
          setAvatarUrl((userProfile as Record<string, unknown>).avatar_url as string || '')
          setZelleId((userProfile as Record<string, unknown>).zelle_id as string || '')
          setZelleQrCode((userProfile as Record<string, unknown>).zelle_qr_code as string || '')
        }
      } catch (error) {
        console.error('Error fetching user:', error)
      }
    }

    fetchUser()
  }, [supabase])

  const handleDarkModeChange = (isDark: boolean) => {
    setTheme(isDark ? 'dark' : 'light')
  }

  if (!user || !mounted) {
    return <div>Loading...</div>
  }

  const isPatient = user.role === 'patient'
  const isCaregiver = user.role === 'caregiver'

  const handleLeaveCircle = async () => {
    if (confirm('Are you sure you want to leave this care circle? This action cannot be undone.')) {
      try {
        const { error } = await (supabase as unknown as { from: (table: string) => { update: (data: Record<string, unknown>) => { eq: (column: string, value: string) => Promise<{ error: unknown }> } } })
          .from('users')
          .update({ is_active: false })
          .eq('id', user.id)

        if (error) throw error

        await supabase.auth.signOut()
        router.push('/')
      } catch (error) {
        console.error('Error leaving circle:', error)
        toast({
          title: "Error", 
          description: "Failed to leave circle",
          variant: "destructive"
        })
      }
    }
  }

  const handleZelleQrUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
          title: "Info",
          description: "Please select an image file",
          variant: "default"
        })
      return
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
          title: "Info",
          description: "File size must be less than 5MB",
          variant: "default"
        })
      return
    }

    try {
      // Generate unique filename
      const fileExt = file.name.split('.').pop()
      const fileName = `${user?.id}-zelle-qr-${Date.now()}.${fileExt}`
      const filePath = `zelle-qr/${fileName}`

      // Upload to Supabase Storage
      const { error: uploadError } = await supabase.storage
        .from('avatars') // Reusing avatars bucket
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false
        })

      if (uploadError) throw uploadError

      // Get public URL
      const { data } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath)

      setZelleQrCode(data.publicUrl)
    } catch (error) {
      console.error('Error uploading Zelle QR code:', error)
      toast({
          title: "Error", 
          description: "Failed to upload QR code. Please try again.",
          variant: "destructive"
        })
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return
    
    setIsSaving(true)

    try {
      const response = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          display_name: userName.trim() || null,
          email_opt_in: emailNotifications,
          avatar_url: avatarUrl || null,
          zelle_id: zelleId.trim() || null,
          zelle_qr_code: zelleQrCode || null
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save profile')
      }

      const data = await response.json()
      if (data.success && data.user) {
        setUser(data.user)
        toast({
          title: "Success",
          description: "Profile saved successfully!",
          variant: "success"
        })
      }
    } catch (error) {
      console.error('Failed to save profile:', error)
      toast({
          title: "Error",
          description: `Failed to save profile: ${error instanceof Error ? error.message : 'Unknown error'}`,
          variant: "destructive"
        })
    } finally {
      setIsSaving(false)
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/auth/signin')
  }

  const getRoleDescription = (role: string) => {
    switch (role) {
      case 'patient':
        return 'You are the patient and have full control over the circle'
      case 'caregiver':
        return 'You can view and participate in the circle as a caregiver'
      default:
        return 'Standard caregiver permissions'
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Settings</h1>
          <p className="text-muted-foreground">
            Manage your account and notification preferences
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">← Back to Dashboard</Link>
          </Button>
        </div>
      </div>

      {/* Profile Avatar */}
      <Card id="profile-avatar">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Profile Avatar
          </CardTitle>
          <CardDescription>
            This name will be displayed to other circle superstars
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Display Name</Label>
              <Input
                id="name"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Enter your name"
              />
            </div>

            <AvatarSelector
              currentAvatar={avatarUrl}
              onAvatarChange={setAvatarUrl}
              userId={user.id}
            />

            {/* Zelle Information - Only for Patients */}
            {user.role === 'patient' && (
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium">Zelle ID</label>
                  <input
                    type="text"
                    value={zelleId}
                    onChange={(e) => setZelleId(e.target.value)}
                    placeholder="Enter your Zelle ID (email or phone)"
                    className="w-full p-3 border rounded-md"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    This will be shown to caregivers for donations
                  </p>
                </div>

                <div>
                  <label className="text-sm font-medium">Zelle QR Code</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleZelleQrUpload}
                      className="hidden"
                      id="zelle-qr-upload"
                    />
                    <label
                      htmlFor="zelle-qr-upload"
                      className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50"
                    >
                      <Upload className="h-4 w-4" />
                      <span className="text-sm">Upload QR Code</span>
                    </label>
                    {zelleQrCode && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setZelleQrCode('')}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                  {zelleQrCode && (
                    <div className="mt-2">
                      <img
                        src={zelleQrCode}
                        alt="Zelle QR Code"
                        className="w-32 h-32 object-contain border rounded"
                      />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    Upload your Zelle QR code image (JPG, PNG up to 5MB)
                  </p>
                </div>
              </div>
            )}

            <Button type="submit" disabled={isSaving} className="w-full">
              {isSaving ? 'Saving...' : 'Save Changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Appearance Settings */}
      <Card id="appearance-settings">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sun className="h-5 w-5" />
            Appearance
          </CardTitle>
          <CardDescription>
            Customize the look and feel of the application
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Dark Mode Toggle */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="dark-mode">Dark Mode</Label>
              <p className="text-sm text-muted-foreground">
                Switch between light and dark themes
              </p>
            </div>
            <Switch
              id="dark-mode"
              checked={mounted && theme === 'dark'}
              onCheckedChange={(checked) => {
                setTheme(checked ? 'dark' : 'light')
                handleDarkModeChange(checked)
              }}
            />
          </div>
          
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {mounted && theme === 'dark' ? (
              <>
                <Moon className="h-4 w-4" />
                <span>Dark mode is enabled</span>
              </>
            ) : (
              <>
                <Sun className="h-4 w-4" />
                <span>Light mode is enabled</span>
              </>
            )}
          </div>

          <Separator />

          {/* Color Scheme Selector */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Color Scheme</Label>
              <p className="text-sm text-muted-foreground">
                Choose a color theme that feels right for you
              </p>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {/* Forest Serenity (Default) */}
              <button
                onClick={() => handleColorSchemeChange('forest-serenity')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'forest-serenity' 
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950 ring-2 ring-emerald-200 dark:ring-emerald-800' 
                    : 'border-emerald-200 dark:border-emerald-800 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-emerald-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Forest Serenity</span>
                  {colorTheme === 'forest-serenity' && (
                    <div className="w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-emerald-500"></div>
                  <div className="w-3 h-3 rounded bg-emerald-400"></div>
                  <div className="w-3 h-3 rounded bg-emerald-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-950 dark:to-emerald-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>

              {/* Warm Sunset */}
              <button
                onClick={() => handleColorSchemeChange('warm-sunset')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'warm-sunset' 
                    ? 'border-orange-500 bg-orange-50 dark:bg-orange-950 ring-2 ring-orange-200 dark:ring-orange-800' 
                    : 'border-orange-200 dark:border-orange-800 hover:border-orange-400 dark:hover:border-orange-600 hover:bg-orange-50/50 dark:hover:bg-orange-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-orange-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Warm Sunset</span>
                  {colorTheme === 'warm-sunset' && (
                    <div className="w-4 h-4 rounded-full bg-orange-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-orange-500"></div>
                  <div className="w-3 h-3 rounded bg-orange-400"></div>
                  <div className="w-3 h-3 rounded bg-orange-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-orange-50 to-orange-100 dark:from-orange-950 dark:to-orange-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>

              {/* Ocean Calm */}
              <button
                onClick={() => handleColorSchemeChange('ocean-calm')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'ocean-calm' 
                    ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950 ring-2 ring-cyan-200 dark:ring-cyan-800' 
                    : 'border-cyan-200 dark:border-cyan-800 hover:border-cyan-400 dark:hover:border-cyan-600 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-cyan-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Ocean Calm</span>
                  {colorTheme === 'ocean-calm' && (
                    <div className="w-4 h-4 rounded-full bg-cyan-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-cyan-500"></div>
                  <div className="w-3 h-3 rounded bg-cyan-400"></div>
                  <div className="w-3 h-3 rounded bg-cyan-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-cyan-50 to-cyan-100 dark:from-cyan-950 dark:to-cyan-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>

              {/* Lavender Dreams */}
              <button
                onClick={() => handleColorSchemeChange('lavender-dreams')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'lavender-dreams' 
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-950 ring-2 ring-purple-200 dark:ring-purple-800' 
                    : 'border-purple-200 dark:border-purple-800 hover:border-purple-400 dark:hover:border-purple-600 hover:bg-purple-50/50 dark:hover:bg-purple-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-purple-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Lavender Dreams</span>
                  {colorTheme === 'lavender-dreams' && (
                    <div className="w-4 h-4 rounded-full bg-purple-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-purple-500"></div>
                  <div className="w-3 h-3 rounded bg-purple-400"></div>
                  <div className="w-3 h-3 rounded bg-purple-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-950 dark:to-purple-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>

              {/* Rose Garden */}
              <button
                onClick={() => handleColorSchemeChange('rose-garden')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'rose-garden' 
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950 ring-2 ring-rose-200 dark:ring-rose-800' 
                    : 'border-rose-200 dark:border-rose-800 hover:border-rose-400 dark:hover:border-rose-600 hover:bg-rose-50/50 dark:hover:bg-rose-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-rose-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Rose Garden</span>
                  {colorTheme === 'rose-garden' && (
                    <div className="w-4 h-4 rounded-full bg-rose-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-rose-500"></div>
                  <div className="w-3 h-3 rounded bg-rose-400"></div>
                  <div className="w-3 h-3 rounded bg-rose-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-rose-50 to-rose-100 dark:from-rose-950 dark:to-rose-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>

              {/* Golden Hour */}
              <button
                onClick={() => handleColorSchemeChange('golden-hour')}
                className={`group relative p-4 rounded-lg border-2 transition-all hover:scale-105 ${
                  colorTheme === 'golden-hour' 
                    ? 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950 ring-2 ring-yellow-200 dark:ring-yellow-800' 
                    : 'border-yellow-200 dark:border-yellow-800 hover:border-yellow-400 dark:hover:border-yellow-600 hover:bg-yellow-50/50 dark:hover:bg-yellow-950/50'
                }`}
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-yellow-500"></div>
                  <span className="text-sm font-medium text-foreground relative z-10">Golden Hour</span>
                  {colorTheme === 'golden-hour' && (
                    <div className="w-4 h-4 rounded-full bg-yellow-500 flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <div className="w-3 h-3 rounded bg-yellow-500"></div>
                  <div className="w-3 h-3 rounded bg-yellow-400"></div>
                  <div className="w-3 h-3 rounded bg-yellow-300"></div>
                </div>
                <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-yellow-50 to-yellow-100 dark:from-yellow-950 dark:to-yellow-900 opacity-0 group-hover:opacity-100 transition-opacity"></div>
              </button>
            </div>

            <div className="text-sm text-muted-foreground">
              <p className="mb-2">Each theme creates a different mood:</p>
              <ul className="space-y-1 list-disc list-inside">
                <li><strong>Warm Sunset:</strong> Energetic and uplifting</li>
                <li><strong>Ocean Calm:</strong> Peaceful and soothing</li>
                <li><strong>Lavender Dreams:</strong> Gentle and nurturing</li>
                <li><strong>Forest Serenity:</strong> Natural and grounding</li>
                <li><strong>Rose Garden:</strong> Warm and caring</li>
                <li><strong>Golden Hour:</strong> Bright and hopeful</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notification Settings */}
      <Card id="notification-settings">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notifications
          </CardTitle>
          <CardDescription>
            Control how you receive notifications
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="email-notifications">Email Notifications</Label>
              <p className="text-sm text-muted-foreground">
                Receive email notifications for important updates
              </p>
            </div>
            <Switch
              id="email-notifications"
              checked={emailNotifications}
              onCheckedChange={setEmailNotifications}
            />
          </div>
          
          <Separator />
          
          <div className="text-sm text-muted-foreground">
            <p className="mb-2">You&apos;ll receive emails for:</p>
            <ul className="space-y-1 list-disc list-inside">
              <li>Bad day alerts from circle superstars</li>
              <li>Task claim confirmations</li>
              <li>Slot reopening notifications</li>
              <li>Gift receipts</li>
            </ul>
          </div>
        </CardContent>
      </Card>

      {/* AI Assistant Settings */}
      <Card id="ai-assistant-settings">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            AI Assistant Settings
          </CardTitle>
          <CardDescription>
            Configure CareBot, your AI care companion
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="carebot-assistant">CareBot Assistant</Label>
              <p className="text-sm text-muted-foreground">
                CareBot helps you organize tasks, get support, and navigate your care journey. You can enable or disable it at any time.
              </p>
            </div>
            <Switch
              id="carebot-assistant"
              checked={true}
              onCheckedChange={() => {}}
            />
          </div>
        </CardContent>
      </Card>

      {/* Account Information */}
      <Card id="account-info">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Account Information
          </CardTitle>
          <CardDescription>
            Your account details and permissions
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Profile</Label>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                <User className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="font-medium">{user.display_name || 'No name set'}</p>
                <p className="text-sm text-muted-foreground">{user.email}</p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Your Role</Label>
            <div className="flex items-center gap-2">
              <span className="font-medium capitalize">{user.role}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {getRoleDescription(user.role)}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Member Since</Label>
            <p className="text-sm text-muted-foreground">
              {new Date().toLocaleDateString('en-US', { 
                year: 'numeric', 
                month: 'long', 
                day: 'numeric' 
              })}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-destructive/20">
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone</CardTitle>
          <CardDescription>
            Irreversible actions
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isCaregiver && (
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Leave Circle</Label>
                <p className="text-sm text-muted-foreground">
                  Remove yourself from this care circle
                </p>
              </div>
              <Button variant="outline" className="text-destructive border-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={handleLeaveCircle}>
                <LogOut className="h-4 w-4 mr-2" />
                Leave Circle
              </Button>
            </div>
          )}
          
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Sign Out</Label>
              <p className="text-sm text-muted-foreground">
                Sign out of your account
              </p>
            </div>
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
