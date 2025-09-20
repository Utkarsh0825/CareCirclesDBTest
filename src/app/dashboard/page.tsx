"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { 
  Clock, 
  DollarSign, 
  Users, 
  FileText, 
  ArrowLeft,
  TrendingUp,
  AlertCircle,
  Copy,
  Heart
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { createClient } from "@/lib/supabase/client"
import { formatDate, getInitials } from "@/lib/utils"
import { MOOD_STATUS } from "@/lib/constants"
import { useToast } from "@/hooks/use-toast"
import { UserAvatar } from "@/components/user-avatar"
import { PatientSymptomsView } from "@/components/patient-symptoms-view"
import Link from "next/link"

interface PatientUpdate {
  id: string
  message: string
  mood_status: keyof typeof MOOD_STATUS
  created_at: string
  patient: {
    display_name: string
    avatar_url?: string
  }
}

interface Task {
  id: string
  title: string
  task_date: string
  start_time: string
  end_time: string
  claimed_slots: number
  max_slots: number
  location?: string
}

interface Gift {
  id: string
  amount: number
  sender: {
    display_name: string
  }
  created_at: string
}

interface CircleStats {
  superstars: number
  updates: number
  invite_code: string
}

interface SymptomEntry {
  id: string
  entry_date: string
  nausea: number | null
  sleep: number | null
  fatigue: number | null
  mood: number | null
  pain: number | null
  energy: number | null
  appetite: number | null
  hair_loss: number | null
  notes: string | null
}

const SYMPTOMS_CONFIG = [
  { key: 'nausea', label: 'Nausea', emoji: '🤢', description: 'Feeling sick to your stomach' },
  { key: 'fatigue', label: 'Fatigue', emoji: '😩', description: 'Feeling tired or exhausted' },
  { key: 'pain', label: 'Pain', emoji: '🩹', description: 'Physical discomfort or aches' },
  { key: 'appetite', label: 'Appetite', emoji: '🍽️', description: 'Desire to eat food' },
  { key: 'sleep', label: 'Sleep', emoji: '😴', description: 'Quality of sleep last night' },
  { key: 'mood', label: 'Mood', emoji: '😊', description: 'Overall emotional well-being' },
  { key: 'energy', label: 'Energy', emoji: '⚡', description: 'Physical energy levels' },
  { key: 'hair_loss', label: 'Hair Loss', emoji: '💇', description: 'Hair thinning or loss' }
] as const

const RATING_LABELS = [
  'Very Mild/Very Good', 
  'Mild/Good',
  'Moderate/Fair',
  'Severe/Poor',
  'Very Severe/Very Poor'
]

const moodOptions = [
  { value: 'great', emoji: '😊', label: 'Great' },
  { value: 'good', emoji: '🙂', label: 'Good' },
  { value: 'okay', emoji: '😐', label: 'Okay' },
  { value: 'tough', emoji: '😔', label: 'Tough' },
  { value: 'bad', emoji: '😢', label: 'Bad' }
] as const

export default function DashboardPage() {
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string; avatar_url?: string } | null>(null)
  const [patient, setPatient] = useState<{ id: string; display_name: string; avatar_url?: string; zelle_id?: string; zelle_qr_code?: string } | null>(null)
  const [latestUpdate, setLatestUpdate] = useState<PatientUpdate | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [gifts, setGifts] = useState<Gift[]>([])
  const [circleStats, setCircleStats] = useState<CircleStats>({ superstars: 0, updates: 0, invite_code: "" })
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const supabase = createClient()
  const { toast } = useToast()

  // Patient-specific state
  const [symptoms, setSymptoms] = useState({
    nausea: 1,
    fatigue: 1,
    pain: 1,
    appetite: 1,
    sleep: 1,
    mood: 1,
    energy: 1,
    hair_loss: 1
  })
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  
  // Mood check-in state
  const [selectedMood, setSelectedMood] = useState<string | null>(null)
  const [moodSubmitting, setMoodSubmitting] = useState(false)
  
  // Caregiver-specific state for viewing patient data
  const [patientMood, setPatientMood] = useState<Record<string, unknown> | null>(null)
  const [patientSymptoms, setPatientSymptoms] = useState<Record<string, unknown> | null>(null)

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const { data: { user: authUser } } = await supabase.auth.getUser()
        if (!authUser) return

        // Use consolidated API to get all data at once
        const response = await fetch('/api/dashboard/consolidated')
        if (!response.ok) return
        
        const data = await response.json()
        if (!data.success || !data.data.userProfile?.circle_id) return
        
        const { userProfile, latestUpdate, tasks, dashboardData, inviteCode, patientInfo, patientMood, patientSymptoms, symptomsEntries } = data.data
        
        setUser(userProfile)
        setLatestUpdate(latestUpdate)
        setTasks(tasks)
        setCircleStats({
          superstars: dashboardData.superstars,
          updates: dashboardData.updates,
          invite_code: inviteCode
        })
        
        if (userProfile.role === 'caregiver') {
          setPatient(patientInfo)
          setPatientMood(patientMood)
          setPatientSymptoms(patientSymptoms)
        } else if (userProfile.role === 'patient' && symptomsEntries.length > 0) {
          setSymptoms(symptomsEntries[0])
        }

        // Get recent gifts
        const { data: giftsData } = await supabase
          .from('gifts')
          .select(`
            id, amount, created_at,
            sender:users!gifts_sender_id_fkey(display_name)
          `)
          .eq('circle_id', userProfile.circle_id)
          .order('created_at', { ascending: false })
          .limit(5)

        if (giftsData) {
          setGifts(giftsData.map((gift: Record<string, unknown>) => ({
            ...gift,
            sender: Array.isArray(gift.sender) 
              ? gift.sender[0] 
              : gift.sender
          })) as Gift[])
        }



      } catch (error) {
        console.error('Error fetching dashboard data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
  }, [supabase])

  // Real-time subscriptions
  useEffect(() => {
    if (!user?.circle_id) return

    // Subscribe to tasks changes
    const tasksChannel = supabase
      .channel('dashboard-tasks')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tasks',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        
        // Refresh tasks data
        fetch('/api/tasks/get')
          .then(res => res.json())
          .then(data => {
            if (data.tasks) {
              const today = new Date().toISOString().split('T')[0]
              const todayTasks = data.tasks.filter((task: Task) => task.task_date === today)
              setTasks(todayTasks)
            }
          })
          .catch(err => console.error('Error refreshing tasks:', err))
      })
      .subscribe()

    // Subscribe to task claims changes
    const claimsChannel = supabase
      .channel('dashboard-claims')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'task_claims'
      }, (payload) => {
        console.log('🎯 Task claim change detected:', payload.eventType, payload.new)
        
        // Refresh tasks data to show updated claims
        fetch('/api/tasks/get')
          .then(res => res.json())
          .then(data => {
            if (data.tasks) {
              const today = new Date().toISOString().split('T')[0]
              const todayTasks = data.tasks.filter((task: Task) => task.task_date === today)
              setTasks(todayTasks)
            }
          })
          .catch(err => console.error('Error refreshing tasks after claim:', err))
      })
      .subscribe()

    // Subscribe to mood entries changes
    const moodChannel = supabase
      .channel('dashboard-mood')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'mood_entries',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('😊 Mood entry detected:', payload.new)
        
        // If current user is caregiver, refresh patient mood
        if (user.role === 'caregiver') {
          fetch('/api/patient/mood')
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                setPatientMood(data.mood)
              }
            })
            .catch(err => console.error('Error refreshing patient mood:', err))
        }
      })
      .subscribe()

    // Subscribe to symptom entries changes
    const symptomsChannel = supabase
      .channel('dashboard-symptoms')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'symptom_entries',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('📊 Symptom entry change detected:', payload.eventType, payload.new)
        
        // If current user is caregiver, refresh patient symptoms
        if (user.role === 'caregiver') {
          fetch('/api/patient/symptoms')
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                setPatientSymptoms(data.symptoms)
              }
            })
            .catch(err => console.error('Error refreshing patient symptoms:', err))
        }
      })
      .subscribe()

    // Subscribe to gifts changes
    const giftsChannel = supabase
      .channel('dashboard-gifts')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'gifts',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('💰 New gift detected:', payload.new)
        
        // Refresh gifts data
        supabase
          .from('gifts')
          .select(`
            id, amount, created_at,
            sender:users!gifts_sender_id_fkey(display_name)
          `)
          .eq('circle_id', user.circle_id)
          .order('created_at', { ascending: false })
          .limit(5)
          .then(({ data: giftsData }) => {
            if (giftsData) {
              setGifts(giftsData.map((gift: Record<string, unknown>) => ({
                ...gift,
                sender: Array.isArray(gift.sender) 
                  ? gift.sender[0] 
                  : gift.sender
              })) as Gift[])
            }
          })
      })
      .subscribe()

    // Subscribe to patient updates changes
    const updatesChannel = supabase
      .channel('dashboard-updates')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'patient_updates',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('📝 New patient update detected:', payload.new)
        
        // Refresh patient updates
        fetch('/api/patient-updates/get')
          .then(res => res.json())
          .then(data => {
            if (data.updates && data.updates.length > 0) {
              setLatestUpdate(data.updates[0])
            }
          })
          .catch(err => console.error('Error refreshing patient updates:', err))
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up real-time subscriptions')
      supabase.removeChannel(tasksChannel)
      supabase.removeChannel(claimsChannel)
      supabase.removeChannel(moodChannel)
      supabase.removeChannel(symptomsChannel)
      supabase.removeChannel(giftsChannel)
      supabase.removeChannel(updatesChannel)
    }
  }, [user?.circle_id, user?.role, supabase])

  const handleSymptomChange = (symptomKey: keyof typeof symptoms, value: number) => {
    setSymptoms(prev => ({
      ...prev,
      [symptomKey]: value
    }))
    setIsSaved(false)
  }

  const saveSymptomEntry = async () => {
    if (!user?.circle_id) return
    setSaving(true)

    try {
      const today = new Date().toISOString().split('T')[0]
      const entryData = {
        circle_id: user.circle_id,
        patient_id: user.id,
        entry_date: today,
        notes: notes.trim() || null,
        ...symptoms
      }

      const response = await fetch('/api/symptoms/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ symptoms, notes }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to save symptoms:', errorData)
        return
      }

      setIsSaved(true)
      setTimeout(() => setIsSaved(false), 3000)
    } catch (error) {
      console.error('Error saving symptom entry:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to save symptom entry",
      })
    } finally {
      setSaving(false)
    }
  }

  const copyInviteCode = () => {
    navigator.clipboard.writeText(circleStats.invite_code)
    toast({
      variant: "success",
      title: "Copied!",
      description: "Invite code copied to clipboard!",
    })
  }

  const submitMood = async (mood: string) => {
    console.log('=== MOOD SUBMISSION STARTED ===', { mood, user: user?.id, circle_id: user?.circle_id })
    
    if (!user?.circle_id) {
      console.log('No circle_id found')
      toast({
        variant: "destructive",
        title: "Error",
        description: "No circle found. Please refresh the page.",
      })
      return
    }
    
    setMoodSubmitting(true)
    try {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (!authUser) {
        console.log('No auth user found')
        toast({
          variant: "destructive",
          title: "Authentication Error",
          description: "Not authenticated. Please sign in again.",
        })
        return
      }
      
      console.log('Saving mood to database...')
      const response = await fetch('/api/mood/entries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          mood: mood as 'great' | 'good' | 'okay' | 'tough' | 'bad',
          notes: null
        }),
      })

      console.log('Mood save response:', response.status, response.ok)
      
      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to save mood:', errorData)
        toast({
          variant: "destructive",
          title: "Error",
          description: `Failed to save mood: ${errorData.error || 'Unknown error'}`,
        })
        return
      }
      
      setSelectedMood(mood)
      console.log('Mood saved successfully, selectedMood set to:', mood)
      
      // Trigger email if tough or bad
      if (mood === 'tough' || mood === 'bad') {
        console.log('Triggering bad day alert for mood:', mood)
        const alertResponse = await fetch('/api/notifications/bad-day', { 
          method: 'POST', 
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mood }) 
        })
        
        console.log('Bad day alert response:', alertResponse.status, alertResponse.ok)
        
        if (alertResponse.ok) {
          const alertData = await alertResponse.json()
          console.log('Alert data:', alertData)
          toast({
            variant: "success",
            title: "Care Circle Notified!",
            description: `Your care circle has been notified! Emails sent to ${alertData.sent} caregivers.`,
          })
        } else {
          const errorData = await alertResponse.json()
          console.error('Bad day alert failed:', errorData)
          toast({
            variant: "destructive",
            title: "Partial Success",
            description: `Mood saved, but there was an issue sending notifications: ${errorData.message || 'Unknown error'}`,
          })
        }
      } else {
        console.log('Regular mood, no alert needed')
        toast({
          variant: "success",
          title: "Mood Saved!",
          description: "Mood saved successfully!",
        })
      }
    } catch (error) {
      console.error('Error submitting mood:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: `Failed to submit mood: ${error}`,
      })
    } finally {
      setMoodSubmitting(false)
      console.log('=== MOOD SUBMISSION COMPLETED ===')
    }
  }

  const getSymptomColor = (value: number) => {
    if (value === 1) return 'bg-green-100 border-green-200'
    if (value <= 2) return 'bg-green-100 border-green-200'
    if (value <= 3) return 'bg-yellow-100 border-yellow-200'
    if (value <= 4) return 'bg-orange-100 border-orange-200'
    return 'bg-red-100 border-red-200'
  }

  const getSymptomTextColor = (value: number) => {
    if (value === 1) return 'text-green-700'
    if (value <= 2) return 'text-green-700'
    if (value <= 3) return 'text-yellow-700'
    if (value <= 4) return 'text-orange-700'
    return 'text-red-700'
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    )
  }

  const unclaimedTasks = tasks.filter(task => task.claimed_slots < task.max_slots)
  const totalGifts = gifts.reduce((sum, gift) => sum + gift.amount, 0)
  const isPatient = user?.role === 'patient'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Welcome back, {user?.display_name}</h1>
          <p className="text-muted-foreground">
            {isPatient 
              ? "Here's what's happening in your care circle today. As a Patient, you can create tasks, post updates, and manage your support circle."
              : "Here's what's happening in your care circle today. As a Caregiver, you can claim tasks, read updates, and support the patient."
            }
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/">← Back to Home</Link>
          </Button>
        </div>
      </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
                  <div className="lg:col-span-2 space-y-6">
                      {/* Mood Check-in - Only for Patients */}
                      {isPatient && (
                        <Card className="border-border/50">
                          <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                              <Heart className="h-5 w-5" />
                              How are you feeling today?
                            </CardTitle>
                            <CardDescription>
                              Your caregivers will be notified if you select Tough or Bad
                            </CardDescription>
                          </CardHeader>
                          <CardContent>
                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-4">
                              {moodOptions.map(option => (
                                <Button
                                  key={option.value}
                                  variant={selectedMood === option.value ? "default" : "outline"}
                                  className="h-20 flex-col gap-2"
                                  onClick={() => submitMood(option.value)}
                                  disabled={moodSubmitting}
                                >
                                  <span className="text-2xl">{option.emoji}</span>
                                  <span className="text-sm">{option.label}</span>
                                </Button>
                              ))}
                            </div>
                            {selectedMood && (
                              <div className="mt-4 text-center text-sm text-muted-foreground">
                                Thank you for sharing. Your caregivers have been notified.
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                      {/* Daily Symptom Tracker - Only for Patients */}
                      {isPatient && (
            <Card className="border-border/50 mt-8">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5" />
                  Daily Symptom Tracker
                </CardTitle>
                <CardDescription>
                  Track common chemo side effects and symptoms daily
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Symptoms Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {SYMPTOMS_CONFIG.map((symptom) => (
                    <div key={symptom.key} className="space-y-2">
                      <div className="text-center">
                        <div className="text-2xl mb-1">{symptom.emoji}</div>
                        <div className="font-medium text-sm">{symptom.label}</div>
                        <div className="text-xs text-muted-foreground">{symptom.description}</div>
                      </div>
                      
                      {/* Rating buttons */}
                      <div className="flex justify-center">
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((rating) => (
                            <button
                              key={rating}
                              onClick={() => handleSymptomChange(symptom.key, rating)}
                              className={`
                                w-6 h-6 rounded-full border-2 text-xs font-medium transition-all
                                ${symptoms[symptom.key] === rating 
                                  ? `${getSymptomColor(rating)} ${getSymptomTextColor(rating)} border-current` 
                                  : 'bg-white border-gray-200 text-gray-400 hover:border-gray-300'
                                }
                              `}
                              title={`${rating} - ${RATING_LABELS[rating - 1]}`}
                            >
                              {rating}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Notes section */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">Notes (Optional)</label>
                  <textarea
                    placeholder="How are you feeling today? Any additional details about your symptoms..."
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value)
                      setIsSaved(false)
                    }}
                    className="min-h-[80px] w-full p-3 border rounded-md resize-none"
                  />
                  <p className="text-xs text-muted-foreground">Not saved yet</p>
                </div>

                {/* Tip */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium text-blue-900">Tip:</p>
                      <p className="text-blue-700">
                        Track symptoms daily to help your care team understand patterns and adjust treatment accordingly.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Save button */}
                <div className="flex items-center justify-between pt-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    {isSaved ? 'Saved!' : 'Not saved yet'}
                  </div>
                  
                  <Button 
                    onClick={saveSymptomEntry}
                    disabled={saving}
                    className="flex items-center gap-2"
                  >
                    {saving ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        Saving...
                      </>
                    ) : isSaved ? (
                      <>
                        ✓ Saved!
                      </>
                    ) : (
                      <>
                        Save Today&apos;s Entry
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
                      )}

                      {/* Patient Mood View - Only for Caregivers */}
                      {!isPatient && patient && (
                        <Card className="border-border/50">
                          <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                              <Heart className="h-5 w-5" />
                              How is {patient.display_name} feeling today?
                            </CardTitle>
                            <CardDescription>
                              Latest mood check-in from the patient
                            </CardDescription>
                          </CardHeader>
                          <CardContent>
                            {patientMood ? (
                              <div className="space-y-4">
                                <div className="flex items-center gap-4">
                                  <div className="text-4xl">
                                    {moodOptions.find(m => m.value === patientMood.status)?.emoji || '😐'}
                                  </div>
                                  <div>
                                    <div className="text-lg font-semibold">
                                      {moodOptions.find(m => m.value === patientMood.status)?.label || 'Unknown'}
                                    </div>
                                    <div className="text-sm text-muted-foreground">
                                      {new Date((patientMood as Record<string, unknown>).created_at as string).toLocaleDateString()} at {new Date((patientMood as Record<string, unknown>).created_at as string).toLocaleTimeString()}
                                    </div>
                                  </div>
                                </div>
                                {Boolean((patientMood as Record<string, unknown>).notes) && (
                                  <div className="bg-gray-50 p-3 rounded-lg">
                                    <p className="text-sm text-gray-700">{(patientMood as Record<string, unknown>).notes as string}</p>
                                  </div>
                                )}
                                {(patientMood.status === 'tough' || patientMood.status === 'bad') && (
                                  <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                                    <div className="flex items-center gap-2">
                                      <AlertCircle className="h-4 w-4 text-red-600" />
                                      <span className="text-sm font-medium text-red-800">
                                        Support Alert: {patient.display_name} is having a difficult day
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-center py-8">
                                <div className="text-4xl mb-2">😐</div>
                                <p className="text-muted-foreground">
                                  {patient.display_name} hasn&apos;t logged their mood yet today
                                </p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                      {/* Patient Symptoms View - Only for Caregivers */}
                      {!isPatient && patient && (
                        <Card className="border-border/50">
                          <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                              <TrendingUp className="h-5 w-5" />
                              {patient.display_name}&apos;s Daily Symptoms
                            </CardTitle>
                            <CardDescription>
                              Latest symptom tracking from the patient
                            </CardDescription>
                          </CardHeader>
                          <CardContent>
                            {patientSymptoms ? (
                              <div className="space-y-4">
                                <div className="text-sm text-muted-foreground mb-4">
                                  Last updated: {new Date((patientSymptoms as Record<string, unknown>).entry_date as string).toLocaleDateString()}
                                </div>
                                
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                                  {SYMPTOMS_CONFIG.map((symptom) => {
                                    const value = Number((patientSymptoms as Record<string, unknown>)[symptom.key]) || 1
                                    return (
                                      <div key={symptom.key} className="text-center">
                                        <div className="text-2xl mb-1">{symptom.emoji}</div>
                                        <div className="font-medium text-sm">{symptom.label}</div>
                                        <div className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium ${getSymptomColor(value)} ${getSymptomTextColor(value)}`}>
                                          {value}
                                        </div>
                                        <div className="text-xs text-muted-foreground mt-1">
                                          {RATING_LABELS[value - 1]}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                                
                                {Boolean((patientSymptoms as Record<string, unknown>).notes) && (
                                  <div className="bg-gray-50 p-3 rounded-lg">
                                    <p className="text-sm text-gray-700">{(patientSymptoms as Record<string, unknown>).notes as string}</p>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-center py-8">
                                <div className="text-4xl mb-2">📊</div>
                                <p className="text-muted-foreground">
                                  {patient.display_name} hasn&apos;t logged any symptoms yet today
                                </p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                      {/* Latest Update - Only for Caregivers */}
                      {!isPatient && latestUpdate && (
            <Card id="warrior-updates">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Latest Update
                </CardTitle>
                <CardDescription>
                  Most recent post from {latestUpdate.patient.display_name}
                </CardDescription>
              </CardHeader>
              <CardContent>
                            <div className="flex gap-3 p-4 bg-muted/30 rounded-lg">
                              <UserAvatar
                                avatarUrl={latestUpdate.patient.avatar_url}
                                displayName={latestUpdate.patient.display_name}
                                size="md"
                              />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{latestUpdate.patient.display_name}</span>
                      <span className="text-2xl">
                        {MOOD_STATUS[latestUpdate.mood_status]?.emoji}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {formatDate(latestUpdate.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-foreground">
                      {latestUpdate.message}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* What's Needed Now */}
          <Card id="whats-needed-section">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                What&apos;s Needed Now
              </CardTitle>
              <CardDescription>
                Unclaimed tasks for today and tomorrow
              </CardDescription>
            </CardHeader>
            <CardContent>
              {unclaimedTasks.length > 0 ? (
                <div className={`space-y-3 ${unclaimedTasks.length > 4 ? 'max-h-96 overflow-y-auto pr-2' : ''}`}>
                  {unclaimedTasks.map((task) => {
                    const availableSlots = task.max_slots - task.claimed_slots
                    
                    return (
                      <div key={task.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex-1">
                          <h4 className="font-medium">{task.title}</h4>
                          <p className="text-sm text-muted-foreground">
                            {task.task_date === new Date().toISOString().split('T')[0] ? 'Today' : 'Tomorrow'} • {task.start_time} • {task.location}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {availableSlots} slot{availableSlots !== 1 ? 's' : ''} available
                          </p>
                        </div>
                        <Button size="sm" asChild>
                          <Link href={`/dashboard/calendar?date=${task.task_date}`}>
                            Claim
                          </Link>
                        </Button>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Clock className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No tasks need claiming</h3>
                  <p className="text-muted-foreground mb-4">
                    All tasks are covered for now. Great job, team!
                  </p>
                  <Button asChild>
                    <Link href="/dashboard/calendar">View Calendar</Link>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Gifts Summary */}
          <Card id="gifts-summary">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                $$ Gifts
              </CardTitle>
              <CardDescription>Support received</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-center">
                <div className="text-2xl font-bold">
                  ${(totalGifts / 100).toFixed(2)}
                </div>
                <p className="text-sm text-muted-foreground">Total raised</p>
              </div>
              
              {gifts.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">Recent gifts:</h4>
                  {gifts.map((gift) => (
                    <div key={gift.id} className="flex justify-between text-sm">
                      <span>{gift.sender?.display_name || 'Anonymous'}</span>
                      <span>${(gift.amount / 100).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
              
              {user?.role === 'patient' ? (
                <Button asChild variant="outline" className="w-full">
                  <Link href="/donate">View Gifts</Link>
                </Button>
              ) : (
                <Button asChild variant="outline" className="w-full">
                  <Link href="/donate">Send Gift</Link>
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Zelle Setup Notification for Caregivers */}
          {user?.role === 'caregiver' && patient && (!patient.zelle_id || !patient.zelle_qr_code) && (
            <Card className="border-orange-200 bg-orange-50">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0">
                    <AlertCircle className="h-5 w-5 text-orange-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-orange-900 mb-1">
                      Zelle Setup Needed
                    </h3>
                    <p className="text-sm text-orange-700 mb-3">
                      {patient.display_name} hasn&apos;t set up their Zelle ID or QR code yet. 
                      They need to add this information to receive gifts from the care circle.
                    </p>
                    <Button 
                      size="sm" 
                      variant="outline" 
                      className="text-orange-700 border-orange-300 hover:bg-orange-100"
                      onClick={async () => {
                        try {
                          const response = await fetch('/api/notifications/zelle-setup', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                            },
                          })

                          if (response.ok) {
                            const data = await response.json()
                            toast({
                              variant: "success",
                              title: "Notification Sent!",
                              description: `Email sent to ${data.patientName} to set up their Zelle information.`,
                            })
                          } else {
                            const errorData = await response.json()
                            toast({
                              variant: "destructive",
                              title: "Failed to Send",
                              description: errorData.error || 'Failed to send notification',
                            })
                          }
                        } catch (error) {
                          console.error('Error sending notification:', error)
                          toast({
                            variant: "destructive",
                            title: "Error",
                            description: "Failed to send notification",
                          })
                        }
                      }}
                    >
                      Notify Patient
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Circle Info */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Circle Info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Superstars</span>
                <span className="font-medium">{circleStats.superstars}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Updates</span>
                <span className="font-medium">{circleStats.updates}</span>
              </div>

              {isPatient && (
                <div className="pt-2 border-t border-border">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">Invite Code</span>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={copyInviteCode}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="bg-muted p-2 rounded text-center font-mono text-lg tracking-widest">
                    {circleStats.invite_code}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Share this code with family and friends</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}