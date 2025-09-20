"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Users, Mail, Calendar, Heart, Crown, UserCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { UserAvatar } from '@/components/user-avatar'
import Link from 'next/link'


import { useToast } from '@/hooks/use-toast'
interface Member {
  id: string
  display_name: string
  email: string
  role: 'patient' | 'caregiver'
  avatar_url?: string
  created_at: string
  last_active?: string
}

export default function MembersPage() {
  const { toast } = useToast()

  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const fetchMembers = async () => {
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

        // Get all members in the circle
        const { data: membersData } = await supabase
          .from('users')
          .select('id, display_name, email, role, avatar_url, created_at')
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: true })

        if (membersData) {
          setMembers(membersData)
        }
      } catch (error) {
        console.error('Error fetching members:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchMembers()
  }, [supabase])

  // Real-time subscriptions for members
  useEffect(() => {
    if (!user?.circle_id) return

    console.log('🔄 Setting up real-time subscriptions for members page:', user.circle_id)

    // Subscribe to users changes (new members joining)
    const membersChannel = supabase
      .channel('members-updates')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'users',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('👥 Member change detected:', payload.eventType, payload.new)
        
        // Refresh members data
        supabase
          .from('users')
          .select('id, display_name, email, role, avatar_url, created_at')
          .eq('circle_id', user.circle_id)
          .order('created_at', { ascending: true })
          .then(({ data: membersData }) => {
            if (membersData) {
              setMembers(membersData)
            }
          })
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up members real-time subscriptions')
      supabase.removeChannel(membersChannel)
    }
  }, [user?.circle_id, supabase])

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading members...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  const patient = members.find(member => member.role === 'patient')
  const caregivers = members.filter(member => member.role === 'caregiver')

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Circle Members</h1>
          <p className="text-muted-foreground">
            Meet the people in your care circle
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard">← Back to Dashboard</Link>
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <Users className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm font-medium">Total Members</p>
                <p className="text-2xl font-bold">{members.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <Heart className="h-5 w-5 text-red-500" />
              <div>
                <p className="text-sm font-medium">Patient</p>
                <p className="text-2xl font-bold">1</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <UserCheck className="h-5 w-5 text-green-500" />
              <div>
                <p className="text-sm font-medium">Caregivers</p>
                <p className="text-2xl font-bold">{caregivers.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Patient Section */}
      {patient && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-yellow-500" />
              Patient
            </CardTitle>
            <CardDescription>
              The person this care circle is supporting
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center space-x-4">
              <UserAvatar
                avatarUrl={patient.avatar_url}
                displayName={patient.display_name}
                size="lg"
              />
              <div className="flex-1">
                <h3 className="text-lg font-semibold">{patient.display_name}</h3>
                <p className="text-muted-foreground">{patient.email}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">
                    Patient
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    Joined {new Date(patient.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Caregivers Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Caregivers ({caregivers.length})
          </CardTitle>
          <CardDescription>
            People supporting the patient
          </CardDescription>
        </CardHeader>
        <CardContent>
          {caregivers.length > 0 ? (
            <div className="space-y-4">
              {caregivers.map((caregiver) => (
                <div key={caregiver.id} className="flex items-center space-x-4 p-4 border rounded-lg">
                  <UserAvatar
                    avatarUrl={caregiver.avatar_url}
                    displayName={caregiver.display_name}
                    size="md"
                  />
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold">{caregiver.display_name}</h3>
                    <p className="text-muted-foreground">{caregiver.email}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                        Caregiver
                      </Badge>
                      <span className="text-sm text-muted-foreground">
                        Joined {new Date(caregiver.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`mailto:${caregiver.email}`}>
                        <Mail className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No Caregivers Yet</h3>
              <p className="text-muted-foreground">
                Share the invite code to add caregivers to your circle
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Invite Section for Patients */}
      {user.role === 'patient' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Invite New Members
            </CardTitle>
            <CardDescription>
              Share your invite code to add more caregivers
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <code className="px-3 py-2 bg-muted rounded-md font-mono text-lg">
                  {user.circle_id?.slice(-8).toUpperCase()}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(user.circle_id?.slice(-8).toUpperCase() || '')
                    toast({
          title: "Info",
          description: "Invite code copied to clipboard!",
          variant: "default"
        })
                  }}
                >
                  Copy
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Share this 8-digit code with people you want to join your care circle
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
