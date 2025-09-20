"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { 
  Smile, 
  TrendingUp, 
  Calendar, 
  BarChart3, 
  ArrowLeft,
  CheckCircle,
  AlertCircle
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/hooks/use-toast'
import Link from 'next/link'
import { format, subDays, startOfWeek, endOfWeek, eachDayOfInterval } from 'date-fns'

interface MoodEntry {
  id: string
  mood: 'great' | 'good' | 'okay' | 'tough' | 'bad'
  notes?: string
  entry_date: string
  created_at: string
}

const MOOD_OPTIONS = [
  { value: 'great', label: 'Great', emoji: '😊', color: 'text-green-600', bgColor: 'bg-green-50', borderColor: 'border-green-200' },
  { value: 'good', label: 'Good', emoji: '🙂', color: 'text-green-500', bgColor: 'bg-green-50', borderColor: 'border-green-200' },
  { value: 'okay', label: 'Okay', emoji: '😐', color: 'text-yellow-500', bgColor: 'bg-yellow-50', borderColor: 'border-yellow-200' },
  { value: 'tough', label: 'Tough', emoji: '😔', color: 'text-orange-500', bgColor: 'bg-orange-50', borderColor: 'border-orange-200' },
  { value: 'bad', label: 'Bad', emoji: '😢', color: 'text-red-500', bgColor: 'bg-red-50', borderColor: 'border-red-200' }
]

const MOOD_VALUES = {
  great: 5,
  good: 4,
  okay: 3,
  tough: 2,
  bad: 1
}

export default function MoodTrackerPage() {
  const [moodEntries, setMoodEntries] = useState<MoodEntry[]>([])
  const [selectedMood, setSelectedMood] = useState<'great' | 'good' | 'okay' | 'tough' | 'bad'>('good')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const supabase = createClient()
  const { toast } = useToast()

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

        // Get mood entries for the last 30 days
        const thirtyDaysAgo = subDays(new Date(), 30)
        const { data: moodData } = await supabase
          .from('mood_entries')
          .select('*')
          .eq('patient_id', (userProfile as Record<string, unknown>).id as string)
          .gte('entry_date', thirtyDaysAgo.toISOString().split('T')[0])
          .order('entry_date', { ascending: false })

        if (moodData) {
          setMoodEntries(moodData)
        }
      } catch (error) {
        console.error('Error fetching mood data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [supabase])

  // Real-time subscriptions for mood entries
  useEffect(() => {
    if (!user?.circle_id || !user?.id) return

    console.log('🔄 Setting up real-time subscriptions for mood tracker page:', user.circle_id)

    // Subscribe to mood entries changes
    const moodChannel = supabase
      .channel('mood-tracker-updates')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'mood_entries',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('😊 New mood entry detected:', payload.new)
        
        // Only add if it's for the current patient
        if (payload.new.patient_id === user.id) {
          setMoodEntries(prev => [payload.new as MoodEntry, ...prev])
        }
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up mood tracker real-time subscriptions')
      supabase.removeChannel(moodChannel)
    }
  }, [user?.circle_id, user?.id, supabase])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.id) return

    setIsSubmitting(true)
    try {
      const today = new Date().toISOString().split('T')[0]
      
      // Check if entry already exists for today
      const existingEntry = moodEntries.find(entry => entry.entry_date === today)
      
      if (existingEntry) {
        // Update existing entry
        const { error } = await (supabase as unknown as {
          from: (table: string) => {
            update: (data: Record<string, unknown>) => {
              eq: (column: string, value: string) => Promise<{ error: unknown }>
            }
          }
        })
          .from('mood_entries')
          .update({
            mood: selectedMood,
            notes: notes.trim() || null,
            updated_at: new Date().toISOString()
          } as Record<string, unknown>)
          .eq('id', existingEntry.id)

        if (error) throw error

        // Update local state
        setMoodEntries(prev => prev.map(entry => 
          entry.id === existingEntry.id 
            ? { ...entry, mood: selectedMood, notes: notes.trim() || undefined }
            : entry
        ))
      } else {
        // Create new entry
        const { error } = await (supabase as unknown as {
          from: (table: string) => {
            insert: (data: Record<string, unknown>) => Promise<{ error: unknown }>
          }
        })
          .from('mood_entries')
          .insert({
            patient_id: user.id,
            mood: selectedMood,
            notes: notes.trim() || null,
            entry_date: today,
            created_at: new Date().toISOString()
          } as Record<string, unknown>)

        if (error) throw error

        // Add to local state
        const newEntry: MoodEntry = {
          id: Date.now().toString(), // Temporary ID
          mood: selectedMood,
          notes: notes.trim() || undefined,
          entry_date: today,
          created_at: new Date().toISOString()
        }
        setMoodEntries(prev => [newEntry, ...prev])
      }

      // Send bad day alert if mood is tough or bad
      if (selectedMood === 'tough' || selectedMood === 'bad') {
        try {
          await fetch('/api/notifications/bad-day', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              circleId: user.circle_id,
              patientName: user.display_name,
              mood: selectedMood,
              content: `Mood check-in: ${selectedMood}${notes ? ` - ${notes}` : ''}`
            })
          })
        } catch (alertError) {
          console.error('Error sending bad day alert:', alertError)
        }
      }

      setNotes('')
      toast({
        title: "Success",
        description: "Mood entry saved successfully!",
        variant: "success"
      })
    } catch (error) {
      console.error('Error saving mood entry:', error)
      toast({
        title: "Error",
        description: "Failed to save mood entry",
        variant: "destructive"
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const getMoodStats = () => {
    const last7Days = moodEntries.slice(0, 7)
    const last30Days = moodEntries.slice(0, 30)
    
    const avg7Days = last7Days.length > 0 
      ? last7Days.reduce((sum, entry) => sum + MOOD_VALUES[entry.mood], 0) / last7Days.length 
      : 0
    
    const avg30Days = last30Days.length > 0 
      ? last30Days.reduce((sum, entry) => sum + MOOD_VALUES[entry.mood], 0) / last30Days.length 
      : 0

    const toughDays = last30Days.filter(entry => entry.mood === 'tough' || entry.mood === 'bad').length

    return { avg7Days, avg30Days, toughDays, totalEntries: moodEntries.length }
  }

  const getWeeklyData = () => {
    const start = startOfWeek(new Date(), { weekStartsOn: 1 }) // Monday
    const end = endOfWeek(new Date(), { weekStartsOn: 1 }) // Sunday
    const weekDays = eachDayOfInterval({ start, end })
    
    return weekDays.map(day => {
      const dayStr = day.toISOString().split('T')[0]
      const entry = moodEntries.find(e => e.entry_date === dayStr)
      return {
        date: day,
        mood: entry?.mood,
        hasEntry: !!entry
      }
    })
  }

  const getMoodEmoji = (mood: string) => {
    const moodOption = MOOD_OPTIONS.find(m => m.value === mood)
    return moodOption ? moodOption.emoji : '😐'
  }

  const getMoodColor = (mood: string) => {
    const moodOption = MOOD_OPTIONS.find(m => m.value === mood)
    return moodOption ? moodOption.color : 'text-gray-500'
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading mood tracker...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  // Only patients can access mood tracker
  if (user.role !== 'patient') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-lg font-semibold mb-2">Access Restricted</h2>
            <p className="text-muted-foreground mb-4">
              Only patients can access the mood tracker.
            </p>
            <Button asChild>
              <Link href="/dashboard">Back to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const stats = getMoodStats()
  const weeklyData = getWeeklyData()
  const todayEntry = moodEntries.find(entry => entry.entry_date === new Date().toISOString().split('T')[0])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Mood Tracker</h1>
          <p className="text-muted-foreground">
            Track your daily mood and emotional well-being
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Entry */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Smile className="h-5 w-5" />
                {todayEntry ? 'Update Today\'s Mood' : 'How are you feeling today?'}
              </CardTitle>
              <CardDescription>
                {todayEntry 
                  ? 'You can update your mood entry for today'
                  : 'Share how you\'re feeling with your care circle'
                }
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Mood Selection */}
                <div className="space-y-3">
                  <Label>Select your mood</Label>
                  <RadioGroup value={selectedMood} onValueChange={(value) => setSelectedMood(value as 'great' | 'good' | 'okay' | 'tough' | 'bad')}>
                    <div className="grid grid-cols-5 gap-2">
                      {MOOD_OPTIONS.map((mood) => (
                        <div key={mood.value} className="flex flex-col items-center space-y-1">
                          <RadioGroupItem 
                            value={mood.value} 
                            id={mood.value}
                            className="peer sr-only"
                          />
                          <Label 
                            htmlFor={mood.value} 
                            className={`cursor-pointer flex flex-col items-center space-y-1 p-3 rounded-lg border-2 border-transparent peer-checked:${mood.borderColor} hover:${mood.bgColor} ${selectedMood === mood.value ? mood.bgColor : ''}`}
                          >
                            <span className="text-3xl">{mood.emoji}</span>
                            <span className="text-sm font-medium">{mood.label}</span>
                          </Label>
                        </div>
                      ))}
                    </div>
                  </RadioGroup>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <Label htmlFor="notes">Notes (optional)</Label>
                  <Textarea
                    id="notes"
                    placeholder="Add any additional thoughts or details about how you're feeling..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                  />
                </div>

                {/* Submit Button */}
                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {todayEntry ? 'Update Mood' : 'Save Mood Entry'}
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Weekly Overview */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                This Week
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-2">
                {weeklyData.map((day, index) => (
                  <div key={index} className="text-center">
                    <div className="text-xs text-muted-foreground mb-1">
                      {format(day.date, 'EEE')}
                    </div>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-lg ${
                      day.hasEntry 
                        ? day.mood === 'great' || day.mood === 'good' 
                          ? 'bg-green-100 text-green-600' 
                          : day.mood === 'okay'
                          ? 'bg-yellow-100 text-yellow-600'
                          : 'bg-red-100 text-red-600'
                        : 'bg-gray-100 text-gray-400'
                    }`}>
                      {day.hasEntry ? getMoodEmoji(day.mood!) : '○'}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {format(day.date, 'd')}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Stats and History */}
        <div className="space-y-6">
          {/* Stats */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5" />
                Mood Statistics
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-primary">
                  {stats.avg7Days.toFixed(1)}
                </div>
                <p className="text-sm text-muted-foreground">7-day average</p>
              </div>
              
              <div className="text-center">
                <div className="text-2xl font-bold text-primary">
                  {stats.avg30Days.toFixed(1)}
                </div>
                <p className="text-sm text-muted-foreground">30-day average</p>
              </div>

              <div className="text-center">
                <div className="text-2xl font-bold text-orange-500">
                  {stats.toughDays}
                </div>
                <p className="text-sm text-muted-foreground">Tough days (30 days)</p>
              </div>

              <div className="text-center">
                <div className="text-2xl font-bold text-primary">
                  {stats.totalEntries}
                </div>
                <p className="text-sm text-muted-foreground">Total entries</p>
              </div>
            </CardContent>
          </Card>

          {/* Recent Entries */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Recent Entries
              </CardTitle>
            </CardHeader>
            <CardContent>
              {moodEntries.length > 0 ? (
                <div className="space-y-3">
                  {moodEntries.slice(0, 5).map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between p-2 border rounded-lg">
                      <div className="flex items-center space-x-3">
                        <span className="text-2xl">{getMoodEmoji(entry.mood)}</span>
                        <div>
                          <p className="text-sm font-medium capitalize">{entry.mood}</p>
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(entry.entry_date), 'MMM d')}
                          </p>
                        </div>
                      </div>
                      {entry.notes && (
                        <div className="text-xs text-muted-foreground max-w-32 truncate">
                          {entry.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4">
                  <Smile className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">No entries yet</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
