"use client"

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Users, Plus, User, Copy, Check, Mail, Trash2, AlertTriangle, Heart } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'


import { useToast } from '@/hooks/use-toast'
export default function SuperstarsPage() {
  const { toast } = useToast()

  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const [members, setMembers] = useState<Array<{
    id: string
    display_name: string
    email: string
    role: string
    avatar_url?: string
    created_at: string
  }>>([])
  const [inviteCode, setInviteCode] = useState('')
  const [showInviteDialog, setShowInviteDialog] = useState(false)
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [copiedInviteCode, setCopiedInviteCode] = useState(false)
  const [memberToRemove, setMemberToRemove] = useState<{id: string, name: string} | null>(null)
  const [showRemoveConfirmation, setShowRemoveConfirmation] = useState(false)
  const [removeConfirmationText, setRemoveConfirmationText] = useState('')
  const [loading, setLoading] = useState(true)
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

        // Get circle info
        const { data: circleData } = await supabase
          .from('circles')
          .select('invite_code')
          .eq('id', (userProfile as Record<string, unknown>).circle_id as string)
          .single()

        if (circleData) {
          setInviteCode((circleData as Record<string, unknown>).invite_code as string)
        }

        // Get members
        const { data: membersData } = await supabase
          .from('users')
          .select('*')
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .eq('is_active', true)
          .order('created_at', { ascending: true })

        setMembers(membersData || [])
      } catch (error) {
        console.error('Error fetching data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [supabase])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading superstars...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  const isPatient = user.role === 'patient'
  const canManageMembers = isPatient

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMemberEmail || !user?.circle_id) return

    try {
      // Send invite email via API
      const response = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: newMemberEmail,
          subject: `You're invited to join CareCircle`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #059669;">You're invited to join CareCircle!</h2>
              <p>Hello!</p>
              <p>You've been invited to join a support circle on CareCircle.</p>
              <p>To join, use this invite code:</p>
              <div style="background: #f3f4f6; padding: 20px; border-radius: 8px; text-align: center; margin: 20px 0;">
                <h3 style="margin: 0; font-family: monospace; font-size: 24px; color: #059669;">${inviteCode}</h3>
              </div>
              <p>Visit <a href="${process.env.NEXT_PUBLIC_APP_URL}/join" style="color: #059669;">CareCircle</a> and enter this code to join the circle.</p>
              <p>Best regards,<br>The CareCircle Team</p>
            </div>
          `
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to send invite')
      }

      setNewMemberEmail('')
      setShowInviteDialog(false)
      toast({
          title: "Success",
          description: "Invite sent successfully!",
          variant: "success"
        })
    } catch (error) {
      console.error('Error sending invite:', error)
      toast({
          title: "Error", 
          description: "Failed to send invite",
          variant: "destructive"
        })
    }
  }

  const handleRemoveMember = async (memberId: string) => {
    if (!user?.circle_id) return

    try {
      const { error } = await (supabase as unknown as { from: (table: string) => { update: (data: Record<string, unknown>) => { eq: (column: string, value: string) => { eq: (column: string, value: string) => Promise<{ error: unknown }> } } } })
        .from('users')
        .update({ is_active: false })
        .eq('id', memberId)
        .eq('circle_id', user.circle_id)

      if (error) throw error

      // Refresh members
      const { data: membersData } = await supabase
        .from('users')
        .select('*')
        .eq('circle_id', user.circle_id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })

      setMembers(membersData || [])
      setMemberToRemove(null)
      setShowRemoveConfirmation(false)
      setRemoveConfirmationText('')
    } catch (error) {
      console.error('Error removing member:', error)
      toast({
          title: "Error", 
          description: "Failed to remove member",
          variant: "destructive"
        })
    }
  }

  const initiateRemoveMember = (memberId: string, memberName: string) => {
    setMemberToRemove({ id: memberId, name: memberName })
    setShowRemoveConfirmation(true)
    setRemoveConfirmationText('')
  }

  const confirmRemoveMember = () => {
    if (memberToRemove && removeConfirmationText === 'REMOVE') {
      handleRemoveMember(memberToRemove.id)
    }
  }

  const copyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode)
      setCopiedInviteCode(true)
      setTimeout(() => setCopiedInviteCode(false), 2000)
    } catch (err) {
      console.error('Failed to copy invite code:', err)
    }
  }

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case 'patient': return 'default'
      case 'caregiver': return 'secondary'
      default: return 'secondary'
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Superstars</h1>
          <p className="text-muted-foreground">
            Manage your support circle superstars and their roles
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">← Back to Dashboard</Link>
          </Button>
          {canManageMembers && (
            <div className="flex gap-2">
              <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
                <DialogTrigger asChild>
                  <Button variant="outline">
                    <Mail className="h-4 w-4 mr-2" />
                    Send Invite
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Send Invite</DialogTitle>
                  </DialogHeader>
                  <form onSubmit={handleSendInvite} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="invite-email">Email Address</Label>
                      <Input
                        id="invite-email"
                        type="email"
                        value={newMemberEmail}
                        onChange={(e) => setNewMemberEmail(e.target.value)}
                        placeholder="friend@example.com"
                        required
                      />
                      <p className="text-sm text-muted-foreground">
                        An invite email will be sent to this address with the join code.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button type="submit" className="flex-1">
                        <Mail className="h-4 w-4 mr-2" />
                        Send Invite
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setShowInviteDialog(false)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          )}
        </div>
      </div>

      {/* Superstars List */}
      <Card id="superstars-list">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Circle Superstars
          </CardTitle>
          <CardDescription>
            {members.length} active superstar{members.length !== 1 ? 's' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <div className="text-center py-8">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No superstars yet</h3>
              <p className="text-muted-foreground mb-4">
                Start by sending invites to add superstars to your support circle.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {members.map(member => (
                <div key={member.id} className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                      <User className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <div className="font-medium">{member.display_name || 'Unnamed User'}</div>
                      <div className="text-sm text-muted-foreground">{member.email}</div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-3">
                    <Badge variant={getRoleBadgeVariant(member.role)}>
                      {member.role === 'patient' && <User className="h-3 w-3 mr-1" />}
                      {member.role === 'caregiver' && <Heart className="h-3 w-3 mr-1" />}
                      {member.role === 'patient' ? 'Patient' : 'Caregiver'}
                    </Badge>
                    
                    {canManageMembers && member.id !== user.id && (
                      <div className="flex gap-2">
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => initiateRemoveMember(member.id, member.display_name || member.email)}
                        >
                          <Trash2 className="h-4 w-4 mr-1" />
                          Remove
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Invite Code */}
      <Card id="invite-code-display">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Invite New Superstars
          </CardTitle>
          <CardDescription>
            Share this invite code with people you want to add to your support circle
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <Input
              value={inviteCode}
              readOnly
              className="font-mono"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={copyInviteCode}
              className="min-w-[100px]"
            >
              {copiedInviteCode ? (
                <>
                  <Check className="h-4 w-4 mr-2" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 mr-2" />
                  Copy
                </>
              )}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            New members can use this code to join your support circle.
          </p>
        </CardContent>
      </Card>

      {/* Double Confirmation Dialog for Member Removal */}
      <AlertDialog open={showRemoveConfirmation} onOpenChange={setShowRemoveConfirmation}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Remove Member
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <p>
                Are you sure you want to remove <strong>{memberToRemove?.name}</strong> from the support circle?
              </p>
              <p className="text-destructive font-medium">
                This action cannot be undone and will remove all their access to the circle.
              </p>
              <div className="space-y-2">
                <Label htmlFor="confirmation-text">
                  Type <strong>REMOVE</strong> to confirm:
                </Label>
                <Input
                  id="confirmation-text"
                  value={removeConfirmationText}
                  onChange={(e) => setRemoveConfirmationText(e.target.value)}
                  placeholder="Type REMOVE here"
                  className="font-mono"
                />
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel 
              onClick={() => {
                setShowRemoveConfirmation(false)
                setMemberToRemove(null)
                setRemoveConfirmationText('')
              }}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmRemoveMember}
              disabled={removeConfirmationText !== 'REMOVE'}
              className="bg-destructive hover:bg-destructive/90"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Remove Member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}