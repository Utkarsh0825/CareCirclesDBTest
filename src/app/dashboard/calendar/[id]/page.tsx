"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { 
  Calendar, 
  Clock, 
  MapPin, 
  Users, 
  User, 
  CheckCircle, 
  AlertCircle,
  ArrowLeft,
  Edit,
  Trash2
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { format } from 'date-fns'
import { useParams } from 'next/navigation'


import { useToast } from '@/hooks/use-toast'
interface Task {
  id: string
  title: string
  description: string
  type: string
  task_date: string
  time_slot: string
  duration_hours: number
  max_slots: number
  claimed_slots: number
  location: string
  special_instructions: string
  created_by: string
  created_at: string
  creator: {
    display_name: string
    avatar_url?: string
  }
}

interface TaskClaim {
  id: string
  task_id: string
  claimed_by: string
  claimed_at: string
  user: {
    display_name: string
    avatar_url?: string
    email: string
  }
}

const TASK_TYPES = {
  meal: 'Meal Preparation',
  delivery: 'Food Delivery',
  transportation: 'Transportation',
  companionship: 'Companionship',
  errands: 'Errands',
  cleaning: 'House Cleaning',
  medical: 'Medical Support',
  other: 'Other'
}

export default function TaskDetailsPage() {
  const { toast } = useToast()

  const [task, setTask] = useState<Task | null>(null)
  const [claims, setClaims] = useState<TaskClaim[]>([])
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const [hasClaimed, setHasClaimed] = useState(false)
  const supabase = createClient()
  const params = useParams()
  const taskId = params.id as string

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

        // Get task details
        const { data: taskData } = await supabase
          .from('tasks')
          .select(`
            *,
            creator:users!tasks_created_by_fkey(display_name, avatar_url)
          `)
          .eq('id', taskId)
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .single()

        if (taskData) {
          const typedTaskData = taskData as Record<string, unknown>
          setTask({
            ...typedTaskData,
            creator: Array.isArray(typedTaskData.creator) ? typedTaskData.creator[0] : typedTaskData.creator
          } as Task)
        }

        // Get task claims
        const { data: claimsData } = await supabase
          .from('task_claims')
          .select(`
            *,
            user:users!task_claims_claimed_by_fkey(display_name, avatar_url, email)
          `)
          .eq('task_id', taskId)
          .order('claimed_at', { ascending: true })

        if (claimsData) {
          const claimsList = claimsData.map((claim: Record<string, unknown>) => ({
            ...claim,
            user: Array.isArray(claim.user) ? claim.user[0] : claim.user
          })) as TaskClaim[]
          setClaims(claimsList)
          setHasClaimed(claimsList.some(claim => claim.claimed_by === (userProfile as Record<string, unknown>).id as string))
        }
      } catch (error) {
        console.error('Error fetching task details:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [supabase, taskId])

  const handleClaimTask = async () => {
    if (!user?.id || !task) return

    setClaiming(true)
    try {
      const { error } = await (supabase as unknown as {
        from: (table: string) => {
          insert: (data: Record<string, unknown>) => Promise<{ error: unknown }>
        }
      })
        .from('task_claims')
        .insert({
          task_id: task.id,
          claimed_by: user.id,
          claimed_at: new Date().toISOString()
        } as Record<string, unknown>)

      if (error) throw error

      // Update task claimed_slots
      const { error: updateError } = await (supabase as unknown as {
        from: (table: string) => {
          update: (data: Record<string, unknown>) => {
            eq: (column: string, value: string) => Promise<{ error: unknown }>
          }
        }
      })
        .from('tasks')
        .update({ claimed_slots: task.claimed_slots + 1 })
        .eq('id', task.id)

      if (updateError) throw updateError

      // Refresh data
      const { data: claimsData } = await supabase
        .from('task_claims')
        .select(`
          *,
          user:users!task_claims_claimed_by_fkey(display_name, avatar_url, email)
        `)
        .eq('task_id', taskId)
        .order('claimed_at', { ascending: true })

      if (claimsData) {
        const claimsList = claimsData.map((claim: Record<string, unknown>) => ({
          ...claim,
          user: Array.isArray(claim.user) ? claim.user[0] : claim.user
        })) as TaskClaim[]
        setClaims(claimsList)
        setHasClaimed(true)
        setTask(prev => prev ? { ...prev, claimed_slots: prev.claimed_slots + 1 } : null)
      }

      toast({
          title: "Success",
          description: "Task claimed successfully!",
          variant: "success"
        })
    } catch (error) {
      console.error('Error claiming task:', error)
      toast({
          title: "Error", 
          description: "Failed to claim task",
          variant: "destructive"
        })
    } finally {
      setClaiming(false)
    }
  }

  const handleUnclaimTask = async () => {
    if (!user?.id || !task) return

    setClaiming(true)
    try {
      const { error } = await supabase
        .from('task_claims')
        .delete()
        .eq('task_id', task.id)
        .eq('claimed_by', user.id)

      if (error) throw error

      // Update task claimed_slots
      const { error: updateError } = await (supabase as unknown as {
        from: (table: string) => {
          update: (data: Record<string, unknown>) => {
            eq: (column: string, value: string) => Promise<{ error: unknown }>
          }
        }
      })
        .from('tasks')
        .update({ claimed_slots: task.claimed_slots - 1 })
        .eq('id', task.id)

      if (updateError) throw updateError

      // Refresh data
      const { data: claimsData } = await supabase
        .from('task_claims')
        .select(`
          *,
          user:users!task_claims_claimed_by_fkey(display_name, avatar_url, email)
        `)
        .eq('task_id', taskId)
        .order('claimed_at', { ascending: true })

      if (claimsData) {
        const claimsList = claimsData.map((claim: Record<string, unknown>) => ({
          ...claim,
          user: Array.isArray(claim.user) ? claim.user[0] : claim.user
        })) as TaskClaim[]
        setClaims(claimsList)
        setHasClaimed(false)
        setTask(prev => prev ? { ...prev, claimed_slots: prev.claimed_slots - 1 } : null)
      }

      toast({
          title: "Success",
          description: "Task unclaimed successfully!",
          variant: "success"
        })
    } catch (error) {
      console.error('Error unclaiming task:', error)
      toast({
          title: "Error", 
          description: "Failed to unclaim task",
          variant: "destructive"
        })
    } finally {
      setClaiming(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading task details...</p>
        </div>
      </div>
    )
  }

  if (!task || !user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-lg font-semibold mb-2">Task Not Found</h2>
            <p className="text-muted-foreground mb-4">
              This task doesn&apos;t exist or you don&apos;t have access to it.
            </p>
            <Button asChild>
              <Link href="/dashboard/calendar">Back to Calendar</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const isFull = task.claimed_slots >= task.max_slots
  const canClaim = !isFull && !hasClaimed && user.role === 'caregiver'
  const isCreator = task.created_by === user.id

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/calendar">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Calendar
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold">{task.title}</h1>
            <p className="text-muted-foreground">
              Created by {task.creator?.display_name}
            </p>
          </div>
        </div>
        {isCreator && (
          <div className="flex space-x-2">
            <Button variant="outline" size="sm">
              <Edit className="h-4 w-4 mr-2" />
              Edit
            </Button>
            <Button variant="outline" size="sm">
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Task Details */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Task Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center space-x-3">
                  <Badge variant="outline" className="bg-blue-50 text-blue-700">
                    {TASK_TYPES[task.type as keyof typeof TASK_TYPES] || 'Other'}
                  </Badge>
                </div>
                <div className="flex items-center space-x-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm">
                    {format(new Date(task.task_date), 'EEEE, MMMM d, yyyy')}
                    {task.time_slot && ` at ${task.time_slot}`}
                  </span>
                </div>
              </div>

              {task.description && (
                <div>
                  <h4 className="font-medium mb-2">Description</h4>
                  <p className="text-muted-foreground whitespace-pre-wrap">{task.description}</p>
                </div>
              )}

              {task.location && (
                <div className="flex items-start space-x-2">
                  <MapPin className="h-4 w-4 text-muted-foreground mt-1" />
                  <div>
                    <h4 className="font-medium">Location</h4>
                    <p className="text-muted-foreground">{task.location}</p>
                  </div>
                </div>
              )}

              {task.special_instructions && (
                <div>
                  <h4 className="font-medium mb-2">Special Instructions</h4>
                  <p className="text-muted-foreground whitespace-pre-wrap">{task.special_instructions}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 pt-4 border-t">
                <div>
                  <h4 className="font-medium">Duration</h4>
                  <p className="text-muted-foreground">{task.duration_hours} {task.duration_hours === 1 ? 'hour' : 'hours'}</p>
                </div>
                <div>
                  <h4 className="font-medium">Created</h4>
                  <p className="text-muted-foreground">
                    {format(new Date(task.created_at), 'MMM d, yyyy')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Claimants */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Claimants ({task.claimed_slots}/{task.max_slots})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {claims.length > 0 ? (
                <div className="space-y-3">
                  {claims.map((claim) => (
                    <div key={claim.id} className="flex items-center justify-between p-3 border rounded-lg">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                          <User className="h-4 w-4 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium">{claim.user?.display_name}</p>
                          <p className="text-sm text-muted-foreground">
                            Claimed {format(new Date(claim.claimed_at), 'MMM d, h:mm a')}
                          </p>
                        </div>
                      </div>
                      <CheckCircle className="h-5 w-5 text-green-500" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No Claimants Yet</h3>
                  <p className="text-muted-foreground">
                    Be the first to claim this task!
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Action Panel */}
        <div className="space-y-6">
          {/* Claim/Unclaim Button */}
          {user.role === 'caregiver' && (
            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent>
                {hasClaimed ? (
                  <Button 
                    onClick={handleUnclaimTask}
                    disabled={claiming}
                    variant="outline"
                    className="w-full"
                  >
                    {claiming ? 'Unclaiming...' : 'Unclaim Task'}
                  </Button>
                ) : canClaim ? (
                  <Button 
                    onClick={handleClaimTask}
                    disabled={claiming}
                    className="w-full"
                  >
                    {claiming ? 'Claiming...' : 'Claim Task'}
                  </Button>
                ) : isFull ? (
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      This task is full. All slots have been claimed.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      Only caregivers can claim tasks.
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          )}

          {/* Task Status */}
          <Card>
            <CardHeader>
              <CardTitle>Task Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Slots Available</span>
                <Badge variant={isFull ? "destructive" : "default"}>
                  {task.max_slots - task.claimed_slots} of {task.max_slots}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Status</span>
                <Badge variant={isFull ? "secondary" : "outline"}>
                  {isFull ? 'Full' : 'Open'}
                </Badge>
              </div>
              {hasClaimed && (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Your Status</span>
                  <Badge variant="default" className="bg-green-100 text-green-800">
                    Claimed
                  </Badge>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
