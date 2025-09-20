"use client"

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MessageCircle, Smile, Meh, Frown, Calendar, Clock, CheckCircle, Heart, Trash2, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatDate, getInitials } from '@/lib/utils'
import { format, addDays, addWeeks, addMonths, addYears, subDays, subWeeks, subMonths, subYears, isSameDay, parseISO, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, eachDayOfInterval, eachWeekOfInterval, eachMonthOfInterval, isToday, isSameMonth, isSameYear } from 'date-fns'
import { useToast } from '@/hooks/use-toast'

interface ChatMessage {
  id: string
  message: string
  created_at: string
  sender: {
    display_name: string
    role: string
  }
}

interface ChemoTreatment {
  id: string
  start_date: string
  cycle_length_days: number
  total_cycles: number
  current_cycle: number
  treatment_dates: string[]
  status: string
}

interface PatientUpdate {
  id: string
  circle_id: string
  patient_id: string
  message: string
  mood_status: string
  created_at: string
  patient?: {
    display_name: string
  }
}

export default function UpdatesPage() {
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const [activeTab, setActiveTab] = useState<'chat' | 'chemo'>('chat')
  
  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatContent, setChatContent] = useState('')
  const [isSubmittingChat, setIsSubmittingChat] = useState(false)
  
  // Patient update state
  const [updates, setUpdates] = useState<PatientUpdate[]>([])
  
  // Chemo state
  const [chemoTreatment, setChemoTreatment] = useState<ChemoTreatment | null>(null)
  const [startDate, setStartDate] = useState('')
  const [cycleLength, setCycleLength] = useState(21)
  const [totalCycles, setTotalCycles] = useState(6)
  const [isSubmittingChemo, setIsSubmittingChemo] = useState(false)
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [viewMode, setViewMode] = useState<'week' | 'month' | 'year'>('month')
  const [currentDate, setCurrentDate] = useState(new Date())
  const [showAllTreatments, setShowAllTreatments] = useState(false)
  const [completingCycle, setCompletingCycle] = useState<number | null>(null)
  const [showCompleteDialog, setShowCompleteDialog] = useState(false)
  const [cycleNotes, setCycleNotes] = useState('')
  const [sideEffects, setSideEffects] = useState('')
  const [energyLevel, setEnergyLevel] = useState(3)
  const [overallFeeling, setOverallFeeling] = useState(3)
  
  const [loading, setLoading] = useState(true)
  const supabase = createClient()
  const { toast } = useToast()
  const chatMessagesEndRef = useRef<HTMLDivElement>(null)
  const chatContainerRef = useRef<HTMLDivElement>(null)
  const chatInputRef = useRef<HTMLInputElement>(null)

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

        // Get chat messages
        const { data: chatData } = await supabase
          .from('chat_messages')
          .select(`
            *,
            sender:users!chat_messages_sender_id_fkey(display_name, role)
          `)
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: true })

        if (chatData) {
          setChatMessages(chatData.map((msg: Record<string, unknown>) => ({
            ...msg,
            sender: Array.isArray(msg.sender) ? msg.sender[0] : msg.sender
          })) as ChatMessage[])
          // Auto-scroll to bottom when chat loads
          setTimeout(() => {
            if (chatMessagesEndRef.current && chatContainerRef.current) {
              chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
            }
          }, 100)
        }

        // Get patient updates
        const { data: updatesData } = await supabase
          .from('patient_updates')
          .select(`
            *,
            patient:users!patient_updates_patient_id_fkey(display_name)
          `)
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: false })

        if (updatesData) {
          setUpdates(updatesData.map((update: Record<string, unknown>) => ({
            ...update,
            patient: Array.isArray(update.patient) ? update.patient[0] : update.patient
          })) as PatientUpdate[])
        }

        // Get chemo treatment (if exists)
        try {
          const chemoResponse = await fetch('/api/chemo/treatments')
          if (chemoResponse.ok) {
            const chemoData = await chemoResponse.json()
            if (chemoData.success && chemoData.treatments.length > 0) {
              const chemo = chemoData.treatments[0]
              setChemoTreatment(chemo)
              setStartDate(chemo.start_date)
              setCycleLength(chemo.cycle_length_days)
              setTotalCycles(chemo.total_cycles)
            }
          }
        } catch (error) {
          console.error('Error fetching chemo treatments:', error)
        }

      } catch (error) {
        console.error('Error fetching data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [supabase])

  // Real-time subscriptions for chat and updates
  useEffect(() => {
    if (!user?.circle_id) return

    console.log('🔄 Setting up real-time subscriptions for updates page:', user.circle_id)

    // Subscribe to chat messages changes
    const chatChannel = supabase
      .channel('updates-chat')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('💬 New chat message detected:', payload.new)
        
        // Get sender info for the new message
        supabase
          .from('users')
          .select('display_name, role')
          .eq('id', payload.new.sender_id)
          .single()
          .then(({ data: senderData }) => {
            if (senderData) {
              const newMessage = {
                ...payload.new,
                sender: senderData
              }
              setChatMessages(prev => [...prev, newMessage as unknown as ChatMessage])
            }
          })
      })
      .subscribe()

    // Subscribe to patient updates changes
    const updatesChannel = supabase
      .channel('updates-patient-updates')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'patient_updates',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('📝 New patient update detected:', payload.new)
        
        // Get patient info for the new update
        supabase
          .from('users')
          .select('display_name')
          .eq('id', payload.new.patient_id)
          .single()
          .then(({ data: patientData }) => {
            if (patientData) {
              const newUpdate = {
                ...payload.new,
                patient: patientData
              }
              setUpdates(prev => [newUpdate as unknown as PatientUpdate, ...prev])
            }
          })
      })
      .subscribe()

    // Subscribe to chemo treatments changes
    const chemoChannel = supabase
      .channel('updates-chemo')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'chemo_treatments',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('💊 Chemo treatment change detected:', payload.eventType, payload.new)
        
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          setChemoTreatment(payload.new as unknown as ChemoTreatment)
          setStartDate((payload.new as Record<string, unknown>).start_date as string)
          setCycleLength((payload.new as Record<string, unknown>).cycle_length_days as number)
          setTotalCycles((payload.new as Record<string, unknown>).total_cycles as number)
        }
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up updates page real-time subscriptions')
      supabase.removeChannel(chatChannel)
      supabase.removeChannel(updatesChannel)
      supabase.removeChannel(chemoChannel)
    }
  }, [user?.circle_id, supabase])

  // Auto-scroll to bottom of chat when new messages arrive
  useEffect(() => {
    if (chatMessagesEndRef.current && chatContainerRef.current) {
      const container = chatContainerRef.current
      const isNearBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 100
      
      // Only auto-scroll if user is near the bottom (within 100px)
      if (isNearBottom) {
        chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
      }
    }
  }, [chatMessages])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading updates...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  const isPatient = user.role === 'patient'

  // Chat handlers
  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatContent.trim() || !user?.circle_id) return

    setIsSubmittingChat(true)
    try {
      const { error } = await (supabase as unknown as { from: (table: string) => { insert: (data: Record<string, unknown>) => Promise<{ error: unknown }> } })
        .from('chat_messages')
        .insert({
          circle_id: user.circle_id,
          sender_id: user.id,
          message: chatContent.trim(),
          message_type: 'text'
        })

      if (error) throw error

      setChatContent('')
      // Real-time subscription will handle updating the chat messages automatically
      // Auto-scroll to bottom after sending
      setTimeout(() => {
        if (chatMessagesEndRef.current && chatContainerRef.current) {
          const container = chatContainerRef.current
          const isNearBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 100
          
          if (isNearBottom) {
            chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
          }
        }
      }, 100)
    } catch (error) {
      console.error('Failed to send message:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to send message",
      })
    } finally {
      setIsSubmittingChat(false)
    }
  }

  // Chemo handlers
  const handleChemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!startDate || !user?.circle_id) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Please fill in all required fields",
      })
      return
    }

    if (cycleLength < 1 || totalCycles < 1) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "Cycle length and total cycles must be at least 1",
      })
      return
    }

    setIsSubmittingChemo(true)
    try {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (!authUser) return

      const treatmentData = {
        circle_id: user.circle_id,
        patient_id: authUser.id,
        start_date: startDate,
        cycle_length_days: cycleLength,
        total_cycles: totalCycles,
        current_cycle: 1,
        status: 'active'
      }

      // Save chemo treatment using API route
      const response = await fetch('/api/chemo/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          treatmentData,
          isUpdate: !!chemoTreatment,
          treatmentId: chemoTreatment?.id
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to save chemo treatment:', errorData)
        toast({
          variant: "destructive",
          title: "Error",
          description: `Failed to save chemo treatment: ${errorData.error || 'Unknown error'}`,
        })
        return
      }

      // Show success message
      toast({
        variant: "success",
        title: "Success!",
        description: "Chemo treatment saved successfully!",
      })
      
      // Refresh chemo data
      try {
        const chemoResponse = await fetch('/api/chemo/treatments')
        if (chemoResponse.ok) {
          const chemoData = await chemoResponse.json()
          if (chemoData.success && chemoData.treatments.length > 0) {
            const chemo = chemoData.treatments[0]
            setChemoTreatment(chemo)
            setStartDate(chemo.start_date)
            setCycleLength(chemo.cycle_length_days)
            setTotalCycles(chemo.total_cycles)
          }
        }
      } catch (error) {
        console.error('Error refreshing chemo data:', error)
      }
    } catch (error) {
      console.error('Failed to save chemo treatment:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to save chemo treatment",
      })
    } finally {
      setIsSubmittingChemo(false)
    }
  }


  const getMoodIcon = (mood: string) => {
    switch (mood) {
      case 'GOOD': return <Smile className="h-4 w-4" />
      case 'OKAY': return <Meh className="h-4 w-4" />
      case 'BAD': return <Frown className="h-4 w-4" />
      default: return <Meh className="h-4 w-4" />
    }
  }

  const getMoodVariant = (mood: string) => {
    switch (mood) {
      case 'GOOD': return 'default'
      case 'OKAY': return 'secondary'
      case 'BAD': return 'destructive'
      default: return 'secondary'
    }
  }

  const generateCalendarDays = () => {
    if (viewMode === 'week') {
      const start = startOfWeek(currentDate)
      return eachDayOfInterval({ start, end: endOfWeek(currentDate) })
    } else if (viewMode === 'month') {
      const start = startOfMonth(currentDate)
      const end = endOfMonth(currentDate)
      const startWeek = startOfWeek(start)
      const endWeek = endOfWeek(end)
      return eachDayOfInterval({ start: startWeek, end: endWeek })
    } else if (viewMode === 'year') {
      const start = startOfYear(currentDate)
      const end = endOfYear(currentDate)
      return eachMonthOfInterval({ start, end })
    }
    return []
  }

  const navigateCalendar = (direction: 'prev' | 'next') => {
    if (viewMode === 'week') {
      setCurrentDate(direction === 'prev' ? subWeeks(currentDate, 1) : addWeeks(currentDate, 1))
    } else if (viewMode === 'month') {
      setCurrentDate(direction === 'prev' ? subMonths(currentDate, 1) : addMonths(currentDate, 1))
    } else if (viewMode === 'year') {
      setCurrentDate(direction === 'prev' ? subYears(currentDate, 1) : addYears(currentDate, 1))
    }
  }

  const goToToday = () => {
    const today = new Date()
    setCurrentDate(today)
    setSelectedDate(today)
  }

  // Generate chemo treatment dates based on the treatment schedule
  const generateChemoTreatmentDates = () => {
    if (!chemoTreatment) return []
    
    const dates = []
    // Parse the start date properly to avoid timezone issues
    const [year, month, day] = chemoTreatment.start_date.split('-').map(Number)
    const startDate = new Date(year, month - 1, day) // month is 0-indexed
    
    for (let cycle = 0; cycle < chemoTreatment.total_cycles; cycle++) {
      const treatmentDate = new Date(startDate)
      // Add the cycle number multiplied by cycle length days
      treatmentDate.setDate(startDate.getDate() + (cycle * chemoTreatment.cycle_length_days))
      
      // Format date consistently for both calendar and timeline
      const year = treatmentDate.getFullYear()
      const month = String(treatmentDate.getMonth() + 1).padStart(2, '0')
      const day = String(treatmentDate.getDate()).padStart(2, '0')
      dates.push(`${year}-${month}-${day}`)
    }
    
    console.log('Generated treatment dates:', dates)
    console.log('Start date:', chemoTreatment.start_date)
    console.log('Parsed start date:', startDate.toISOString())
    console.log('Cycle length:', chemoTreatment.cycle_length_days)
    console.log('Total cycles:', chemoTreatment.total_cycles)
    
    return dates
  }

  // Check if a date has a chemo treatment
  const hasChemoTreatment = (date: Date) => {
    if (!chemoTreatment) return false
    
    // Use local date string to avoid timezone issues
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    
    const treatmentDates = generateChemoTreatmentDates()
    const hasTreatment = treatmentDates.includes(dateStr)
    
    return hasTreatment
  }

  // Complete a chemo cycle
  const handleCompleteCycle = async (cycleNumber: number) => {
    if (!chemoTreatment) return

    setCompletingCycle(cycleNumber)
    setShowCompleteDialog(true)
  }

  // Submit cycle completion
  const handleSubmitCycleCompletion = async () => {
    if (!chemoTreatment || !completingCycle) return

    try {
      const response = await fetch('/api/chemo/complete-cycle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chemoTreatmentId: chemoTreatment.id,
          cycleNumber: completingCycle,
          notes: cycleNotes,
          sideEffects: sideEffects,
          energyLevel: energyLevel,
          overallFeeling: overallFeeling
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to complete cycle:', errorData)
        toast({
          variant: "destructive",
          title: "Error",
          description: `Failed to complete cycle: ${errorData.error || 'Unknown error'}`,
        })
        return
      }

      toast({
        variant: "success",
        title: "Cycle Completed!",
        description: "Cycle completed successfully!",
      })
      
      // Reset form
      setCycleNotes('')
      setSideEffects('')
      setEnergyLevel(3)
      setOverallFeeling(3)
      setShowCompleteDialog(false)
      setCompletingCycle(null)

      // Refresh chemo data
      try {
        const chemoResponse = await fetch('/api/chemo/treatments')
        if (chemoResponse.ok) {
          const chemoData = await chemoResponse.json()
          if (chemoData.success && chemoData.treatments.length > 0) {
            const chemo = chemoData.treatments[0]
            setChemoTreatment(chemo)
            setStartDate(chemo.start_date)
            setCycleLength(chemo.cycle_length_days)
            setTotalCycles(chemo.total_cycles)
          }
        }
      } catch (error) {
        console.error('Error refreshing chemo data:', error)
      }
    } catch (error) {
      console.error('Failed to complete cycle:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to complete cycle",
      })
    }
  }

  // Delete all chemo treatments
  const handleDeleteAllChemo = async () => {
    if (!chemoTreatment) return

    const confirmed = confirm('Are you sure you want to delete all chemo treatment data? This action cannot be undone.')
    if (!confirmed) return

    try {
      const response = await fetch(`/api/chemo/delete?id=${chemoTreatment.id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to delete chemo treatment:', errorData)
        toast({
          variant: "destructive",
          title: "Error",
          description: `Failed to delete chemo treatment: ${errorData.error || 'Unknown error'}`,
        })
        return
      }

      toast({
        variant: "success",
        title: "Deleted!",
        description: "All chemo treatment data deleted successfully!",
      })
      
      // Reset chemo data
      setChemoTreatment(null)
      setStartDate('')
      setCycleLength(21)
      setTotalCycles(6)
    } catch (error) {
      console.error('Failed to delete chemo treatment:', error)
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to delete chemo treatment",
      })
    }
  }

  return (
    <div className="space-y-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Daily Updates</h1>
          <p className="text-muted-foreground">
            Share how you&apos;re feeling and keep your support circle updated.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">← Back to Dashboard</Link>
          </Button>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-2 mb-6">
        <Button
          variant={activeTab === 'chat' ? 'default' : 'outline'}
          onClick={() => setActiveTab('chat')}
          className="flex items-center gap-2"
        >
          <MessageCircle className="h-4 w-4" />
          Chat Update
        </Button>
        <Button
          variant={activeTab === 'chemo' ? 'default' : 'outline'}
          onClick={() => setActiveTab('chemo')}
          className="flex items-center gap-2"
        >
          <Calendar className="h-4 w-4" />
          Chemo Update
        </Button>
      </div>


      {/* Chat Update Tab */}
      {activeTab === 'chat' && (
        <div className="space-y-6">

          {/* Group Chat */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5" />
                Group Chat
              </CardTitle>
              <CardDescription>
                {user ? `${user.role === 'patient' ? '1' : 'Multiple'} members in this circle` : 'Loading...'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chatMessages.length === 0 ? (
                <div 
                  className="text-center py-8 cursor-text"
                  onClick={() => chatInputRef.current?.focus()}
                >
                  <MessageCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No messages yet</h3>
                  <p className="text-muted-foreground">
                    Start a conversation with your care circle!
                  </p>
                </div>
              ) : (
                <div 
                  ref={chatContainerRef} 
                  className="space-y-4 max-h-96 overflow-y-auto cursor-text"
                  onClick={() => chatInputRef.current?.focus()}
                >
                  {chatMessages.map(message => (
                    <div key={message.id} className="flex gap-3 p-3 bg-muted/30 rounded-lg">
                      <Avatar className="h-8 w-8">
                        <AvatarFallback className="text-xs">
                          {getInitials(message.sender?.display_name || 'U')}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium text-sm">
                            {message.sender?.display_name || 'Unknown'}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {message.sender?.role || 'user'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(message.created_at)}
                          </span>
                        </div>
                        <p className="text-sm text-foreground">
                          {message.message}
                        </p>
                      </div>
                    </div>
                  ))}
                  {/* Invisible element to scroll to */}
                  <div ref={chatMessagesEndRef} />
                </div>
              )}

              {/* Chat Input */}
              <form onSubmit={handleChatSubmit} className="mt-4 flex gap-2">
                <Input
                  ref={chatInputRef}
                  placeholder="Type your message..."
                  value={chatContent}
                  onChange={(e) => setChatContent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleChatSubmit(e)
                    }
                  }}
                  className="flex-1"
                />
                <Button type="submit" disabled={isSubmittingChat || !chatContent.trim()}>
                  {isSubmittingChat ? 'Sending...' : 'Send'}
                </Button>
              </form>
              <p className="text-xs text-muted-foreground mt-2">
                Press Enter to send - Updates automatically
              </p>
            </CardContent>
          </Card>

          {/* Updates List */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5" />
                Recent Updates
              </CardTitle>
              <CardDescription>
                Latest posts from your support circle
              </CardDescription>
            </CardHeader>
            <CardContent>
              {updates.length === 0 ? (
                <div className="text-center py-8">
                  <MessageCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium mb-2">No updates yet</h3>
                  <p className="text-muted-foreground">
                    {isPatient ? "Share your first update to get started!" : "Updates from the patient will appear here."}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {updates.map(update => (
                    <div key={update.id} className="flex gap-3 p-4 bg-muted/30 rounded-lg">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback>
                          {update.patient?.display_name?.split(' ').map((n: string) => n[0]).join('') || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium">
                            {update.patient?.display_name || 'Unknown'}
                          </span>
                          <Badge 
                            variant={getMoodVariant(update.mood_status)}
                          >
                            {getMoodIcon(update.mood_status)}
                            <span className="ml-1">{update.mood_status}</span>
                          </Badge>
                          <span className="text-sm text-muted-foreground">
                            {new Date(update.created_at).toLocaleDateString('en-US', { 
                              month: 'short', 
                              day: 'numeric', 
                              hour: 'numeric', 
                              minute: '2-digit' 
                            })}
                          </span>
                        </div>
                        <p className="text-sm text-foreground">
                          {update.message}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Chemo Update Tab */}
      {activeTab === 'chemo' && (
        <div className="space-y-6">
          {/* Treatment Calendar */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Treatment Calendar
              </CardTitle>
              <CardDescription>
                Navigate through weeks, months, and years to plan and track your chemo schedule
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between mb-4">
                <Select value={viewMode} onValueChange={(value: 'week' | 'month' | 'year') => setViewMode(value)}>
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="week">Week</SelectItem>
                    <SelectItem value="month">Month</SelectItem>
                    <SelectItem value="year">Year</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={goToToday}>Today</Button>
                  {isPatient && (
                    <Button size="sm">Schedule Chemo</Button>
                  )}
                </div>
              </div>
              
              {/* Calendar Display */}
              <div className="border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-center text-lg font-medium">
                    {viewMode === 'year' 
                      ? currentDate.getFullYear()
                      : currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                    }
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => navigateCalendar('prev')}>
                      ←
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => navigateCalendar('next')}>
                      →
                    </Button>
                  </div>
                </div>
                
                <div className="space-y-2">
                  {viewMode === 'week' && (
                    <div className="grid grid-cols-7 gap-2">
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                        <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">
                          {day}
                        </div>
                      ))}
                      {generateCalendarDays().map(date => {
                        const dateStr = date.toISOString().split('T')[0]
                        const isSelected = isSameDay(date, selectedDate)
                        const isCurrentDay = isToday(date)
                        const hasTreatment = hasChemoTreatment(date)
                        
                        return (
                          <Button
                            key={dateStr}
                            variant={isSelected ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => setSelectedDate(date)}
                            className={`h-12 flex flex-col items-center justify-center ${
                              isSelected ? 'bg-green-600 text-white border-green-600 font-bold' : ''
                            } ${isCurrentDay && !isSelected ? 'ring-2 ring-primary bg-primary/10' : ''} ${
                              hasTreatment ? 'bg-red-100 border-red-300' : ''
                            }`}
                          >
                            <div className="text-sm font-semibold">{format(date, 'd')}</div>
                            {hasTreatment && (
                              <div className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-red-600'}`}>💊</div>
                            )}
                          </Button>
                        )
                      })}
                    </div>
                  )}

                  {viewMode === 'month' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-7 gap-2">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                          <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">
                            {day}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-2">
                        {generateCalendarDays().map(date => {
                          const dateStr = date.toISOString().split('T')[0]
                          const isSelected = isSameDay(date, selectedDate)
                          const isCurrentDay = isToday(date)
                          const isCurrentMonth = isSameMonth(date, currentDate)
                          const hasTreatment = hasChemoTreatment(date)
                          
                          return (
                            <Button
                              key={dateStr}
                              variant={isSelected ? 'default' : 'outline'}
                              size="sm"
                              onClick={() => setSelectedDate(date)}
                            className={`h-12 flex flex-col items-center justify-center ${
                              isSelected ? 'bg-green-600 text-white border-green-600 font-bold' : ''
                            } ${isCurrentDay && !isSelected ? 'ring-2 ring-primary bg-primary/10' : ''} ${
                              !isCurrentMonth ? 'opacity-50' : ''
                            } ${hasTreatment ? 'bg-red-100 border-red-300' : ''}`}
                            >
                              <div className="text-sm font-semibold">{format(date, 'd')}</div>
                              {hasTreatment && (
                                <div className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-red-600'}`}>💊</div>
                              )}
                            </Button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {viewMode === 'year' && (
                    <div className="grid grid-cols-4 gap-4">
                      {generateCalendarDays().map(month => {
                        const monthStr = format(month, 'yyyy-MM')
                        const isCurrentMonth = isSameMonth(month, currentDate)
                        
                        return (
                          <Button
                            key={monthStr}
                            variant={isCurrentMonth ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => {
                              setCurrentDate(month)
                              setViewMode('month')
                            }}
                            className="h-16 flex flex-col items-center justify-center"
                          >
                            <div className="text-sm font-semibold">{format(month, 'MMM')}</div>
                          </Button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
              
              {/* Treatment Schedule Display */}
              {chemoTreatment && (
                <div className="mt-4 space-y-4">
                  {/* Treatment Overview Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-center">
                      <div className="text-2xl font-bold text-green-600">
                        {(() => {
                          const today = new Date()
                          const treatmentDates = generateChemoTreatmentDates()
                          const completedCycles = treatmentDates.filter(date => 
                            new Date(date + 'T00:00:00') < today
                          ).length
                          return completedCycles + 1
                        })()}
                      </div>
                      <div className="text-xs text-green-700">Current Cycle</div>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
                      <div className="text-2xl font-bold text-blue-600">{chemoTreatment.total_cycles}</div>
                      <div className="text-xs text-blue-700">Total Cycles</div>
                    </div>
                    <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-center">
                      <div className="text-2xl font-bold text-purple-600">{chemoTreatment.cycle_length_days}</div>
                      <div className="text-xs text-purple-700">Days Between</div>
                    </div>
                    <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-center">
                      <div className="text-2xl font-bold text-orange-600">
                        {(() => {
                          const today = new Date()
                          const treatmentDates = generateChemoTreatmentDates()
                          const completedCycles = treatmentDates.filter(date => 
                            new Date(date + 'T00:00:00') < today
                          ).length
                          return Math.round((completedCycles / chemoTreatment.total_cycles) * 100)
                        })()}%
                      </div>
                      <div className="text-xs text-orange-700">Progress</div>
                    </div>
                  </div>

                  {/* Treatment Timeline */}
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="font-semibold text-gray-900 flex items-center gap-2">
                        <Calendar className="h-5 w-5" />
                        Treatment Timeline
                      </h4>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAllTreatments(!showAllTreatments)}
                          className="text-xs"
                        >
                          {showAllTreatments ? 'Show Less' : 'Show All'}
                        </Button>
                        {isPatient && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleDeleteAllChemo}
                            className="text-xs"
                          >
                            <Trash2 className="h-3 w-3 mr-1" />
                            Delete All
                          </Button>
                        )}
                      </div>
                    </div>
                    
                    <div className="space-y-2">
                      {generateChemoTreatmentDates().slice(0, showAllTreatments ? undefined : 3).map((date, index) => {
                        const treatmentDate = new Date(date + 'T00:00:00')
                        const today = new Date()
                        const isToday = isSameDay(treatmentDate, today)
                        const isPast = treatmentDate < today
                        const isFuture = treatmentDate > today
                        
                        const isCompleted = isPast
                        const isCurrent = isToday
                        const isUpcoming = isFuture
                        
                        return (
                          <div
                            key={date}
                            className={`flex items-center justify-between p-3 rounded-lg border ${
                              isCompleted 
                                ? 'bg-green-50 border-green-200' 
                                : isCurrent 
                                ? 'bg-blue-50 border-blue-200' 
                                : 'bg-gray-50 border-gray-200'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                                isCompleted 
                                  ? 'bg-green-500 text-white' 
                                  : isCurrent 
                                  ? 'bg-blue-500 text-white' 
                                  : 'bg-gray-300 text-gray-600'
                              }`}>
                                {isCompleted ? '✓' : index + 1}
                              </div>
                              <div>
                                <div className="font-medium text-gray-900">
                                  Cycle {index + 1}
                                </div>
                                <div className="text-sm text-gray-600">
                                  {new Date(date + 'T00:00:00').toLocaleDateString('en-US', { 
                                    weekday: 'long', 
                                    year: 'numeric', 
                                    month: 'long', 
                                    day: 'numeric' 
                                  })}
                                </div>
                              </div>
                            </div>
                            <div className="text-right flex flex-col items-end gap-2">
                              <div className={`text-xs font-medium ${
                                isCompleted 
                                  ? 'text-green-600' 
                                  : isCurrent 
                                  ? 'text-blue-600' 
                                  : 'text-gray-500'
                              }`}>
                                {isCompleted ? 'Completed' : isCurrent ? 'Current' : 'Upcoming'}
                              </div>
                              {isCurrent && isToday && (
                                <div className="text-xs text-blue-500">Today&apos;s Treatment</div>
                              )}
                              
                              {/* Action buttons for patients */}
                              {isPatient && (
                                <div className="flex gap-1">
                                  {isToday && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleCompleteCycle(index + 1)}
                                      className="text-xs h-6 px-2"
                                    >
                                      <Check className="h-3 w-3 mr-1" />
                                      Mark Done
                                    </Button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                      
                      {!showAllTreatments && generateChemoTreatmentDates().length > 3 && (
                        <div className="text-center pt-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowAllTreatments(true)}
                            className="text-blue-600 hover:text-blue-700"
                          >
                            ... and {generateChemoTreatmentDates().length - 3} more treatments
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Chemo Progress Tracker - Only for patients */}
          {isPatient && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Chemo Progress Tracker
                </CardTitle>
                <CardDescription>
                  Track your chemotherapy treatment progress and cycle phases
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleChemoSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="startDate">Start Date</Label>
                    <Input
                      id="startDate"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cycleLength">Cycle Length (days)</Label>
                    <Input
                      id="cycleLength"
                      type="number"
                      value={cycleLength}
                      onChange={(e) => setCycleLength(parseInt(e.target.value))}
                      min="1"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="totalCycles">Total Cycles</Label>
                    <Input
                      id="totalCycles"
                      type="number"
                      value={totalCycles}
                      onChange={(e) => setTotalCycles(parseInt(e.target.value))}
                      min="1"
                      required
                    />
                  </div>
                </div>
                
                <Button type="submit" disabled={isSubmittingChemo || !startDate}>
                  {isSubmittingChemo ? 'Saving...' : 'Start Tracking'}
                </Button>
              </form>
            </CardContent>
          </Card>
          )}

          {/* Treatment Milestones */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                Treatment Milestones
              </CardTitle>
              <CardDescription>
                Celebrate important milestones in your treatment journey
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-medium">
                    1
                  </div>
                  <span className="font-medium">First Treatment</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-sm font-medium">
                    2
                  </div>
                  <span className="font-medium text-muted-foreground">Halfway Point</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-sm font-medium">
                    3
                  </div>
                  <span className="font-medium text-muted-foreground">Last Treatment</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-sm font-medium">
                    4
                  </div>
                  <span className="font-medium text-muted-foreground">Treatment Complete</span>
                </div>
              </div>
              
              <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-sm text-green-800">
                  <Heart className="inline h-4 w-4 mr-1" />
                  Every milestone is a step closer to recovery. You&apos;re doing amazing! 💪
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Cycle Completion Dialog */}
      <Dialog open={showCompleteDialog} onOpenChange={setShowCompleteDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete Cycle {completingCycle}</DialogTitle>
            <DialogDescription>
              Mark this cycle as completed and share how you&apos;re feeling.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cycleNotes">Notes (optional)</Label>
              <Textarea
                id="cycleNotes"
                placeholder="How did this cycle go? Any observations..."
                value={cycleNotes}
                onChange={(e) => setCycleNotes(e.target.value)}
                rows={3}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="sideEffects">Side Effects (optional)</Label>
              <Textarea
                id="sideEffects"
                placeholder="Any side effects you experienced..."
                value={sideEffects}
                onChange={(e) => setSideEffects(e.target.value)}
                rows={2}
              />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="energyLevel">Energy Level (1-5)</Label>
                <Select value={energyLevel.toString()} onValueChange={(value) => setEnergyLevel(parseInt(value))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 - Very Low</SelectItem>
                    <SelectItem value="2">2 - Low</SelectItem>
                    <SelectItem value="3">3 - Moderate</SelectItem>
                    <SelectItem value="4">4 - Good</SelectItem>
                    <SelectItem value="5">5 - Excellent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="overallFeeling">Overall Feeling (1-5)</Label>
                <Select value={overallFeeling.toString()} onValueChange={(value) => setOverallFeeling(parseInt(value))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 - Very Poor</SelectItem>
                    <SelectItem value="2">2 - Poor</SelectItem>
                    <SelectItem value="3">3 - Okay</SelectItem>
                    <SelectItem value="4">4 - Good</SelectItem>
                    <SelectItem value="5">5 - Great</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCompleteDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitCycleCompletion}>
              Complete Cycle
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}