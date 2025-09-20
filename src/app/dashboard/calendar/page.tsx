"use client"

import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Calendar, CalendarDays, Clock, MapPin, Users, Plus, Download, HelpCircle, AlertTriangle, Edit, Trash2, CheckCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useToast } from '@/hooks/use-toast'
import { createClient } from '@/lib/supabase/client'
import { format, addDays, addWeeks, addMonths, addYears, subDays, subWeeks, subMonths, subYears, isSameDay, parseISO, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear, eachDayOfInterval, eachWeekOfInterval, eachMonthOfInterval, isToday, isSameMonth, isSameYear } from 'date-fns'
import { formatDateForDB, taskDateMatchesCalendarDate } from '@/lib/utils'
import Link from 'next/link'

const TASK_CATEGORIES = [
  'meal', 'delivery', 'laundry', 'ride', 'visit', 'meds', 'other'
]

type TaskWithCategory = {
  id: string
  title: string
  description?: string
  task_date: string
  start_time?: string
  end_time?: string
  location?: string
  category?: string
  max_slots: number
  claimed_slots: number
  status: string
  created_at: string
  updated_at: string
  task_claims?: Array<{
    id: string
    claimed_by: string
    claimed_at: string
    status: string
    notes?: string
    users?: {
      id: string
      display_name: string
      avatar_url?: string
    }
  }>
}

export default function CalendarPage() {
  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string } | null>(null)
  const [tasks, setTasks] = useState<TaskWithCategory[]>([])
  const [selectedDate, setSelectedDate] = useState(formatDateForDB(new Date()))
  
  // Debug logging for selectedDate
  console.log('Selected date:', selectedDate)
  const [showNewTaskDialog, setShowNewTaskDialog] = useState(false)
  const [calendarView, setCalendarView] = useState<'week' | 'month' | 'year'>('week')
  const [currentDate, setCurrentDate] = useState(new Date())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null)
  const searchParams = useSearchParams()
  const supabase = createClient()
  const { toast } = useToast()
  
  const [newTask, setNewTask] = useState({
    title: '',
    category: 'meal',
    details: '',
    task_date: formatDateForDB(new Date()),
    start_time: '',
    end_time: '',
    location: '',
    max_slots: 1
  })

  // Debug logging for newTask initialization
  console.log('NewTask initialized with date:', formatDateForDB(new Date()))

  const fetchData = useCallback(async () => {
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

      // Get tasks
      const { data: tasksData } = await supabase
        .from('tasks')
        .select(`
          *,
          task_claims:task_claims(
            id,
            claimed_by,
            claimed_at,
            user:users!task_claims_claimed_by_fkey(display_name)
          )
        `)
        .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
        .order('task_date', { ascending: true })

      setTasks(tasksData || [])
      
      // Debug logging for tasks
      console.log('TASKS LOADED:', tasksData?.map((t: Record<string, unknown>) => ({
        title: t.title,
        task_date: t.task_date,
        id: t.id
      })))

      // Handle URL parameters for filtering
      const filter = searchParams.get('filter')
      const date = searchParams.get('date')
      
      if (filter === 'unclaimed' && date) {
        setSelectedDate(date)
        setCurrentDate(new Date(date))
      }
    } catch (error) {
      console.error('Error fetching data:', error)
    } finally {
      setLoading(false)
    }
  }, [supabase, searchParams])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Real-time subscriptions for tasks and claims
  useEffect(() => {
    if (!user?.circle_id) return

    console.log('🔄 Setting up real-time subscriptions for calendar page:', user.circle_id)

    // Subscribe to tasks changes
    const tasksChannel = supabase
      .channel('calendar-tasks')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tasks',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('📋 Task change detected in calendar:', payload.eventType, payload.new)
        
        // Refresh tasks data
        supabase
          .from('tasks')
          .select(`
            *,
            task_claims:task_claims(
              id,
              claimed_by,
              claimed_at,
              user:users!task_claims_claimed_by_fkey(display_name)
            )
          `)
          .eq('circle_id', user.circle_id)
          .order('task_date', { ascending: true })
          .then(({ data: tasksData }) => {
            setTasks(tasksData || [])
          })
      })
      .subscribe()

    // Subscribe to task claims changes
    const claimsChannel = supabase
      .channel('calendar-claims')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'task_claims'
      }, (payload) => {
        console.log('🎯 Task claim change detected in calendar:', payload.eventType, payload.new)
        
        // Refresh tasks data to show updated claims
        supabase
          .from('tasks')
          .select(`
            *,
            task_claims:task_claims(
              id,
              claimed_by,
              claimed_at,
              user:users!task_claims_claimed_by_fkey(display_name)
            )
          `)
          .eq('circle_id', user.circle_id)
          .order('task_date', { ascending: true })
          .then(({ data: tasksData }) => {
            setTasks(tasksData || [])
          })
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up calendar real-time subscriptions')
      supabase.removeChannel(tasksChannel)
      supabase.removeChannel(claimsChannel)
    }
  }, [user?.circle_id, supabase])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading calendar...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  const isPatient = user.role === 'patient'
  const canCreateTasks = isPatient

  // Check if we're filtering for unclaimed tasks (from bad day alert)
  const isFilteringUnclaimed = searchParams.get('filter') === 'unclaimed'
  const filterDate = searchParams.get('date')

  const tasksForSelectedDate = tasks.filter(t => {
    // Use direct string comparison to avoid timezone issues
    const matches = t.task_date === selectedDate
    
    // Debug logging for selected date filtering
    if (t.title === 'ds' || t.title === 'asd') {
      console.log('TASKS FOR SELECTED DATE DEBUG:', {
        taskTitle: t.title,
        taskDate: t.task_date,
        selectedDate: selectedDate,
        matches: matches
      })
    }
    
    return matches
  })
  
  // Get today's tasks (for reference)
  const today = new Date()
  const todaysTasks = tasks.filter(t => taskDateMatchesCalendarDate(t.task_date, today))
  
  // Get upcoming tasks (next 7 days and beyond)
  const upcomingTasks = tasks.filter(t => {
    // Create date in local timezone to avoid UTC conversion issues
    const taskDate = new Date(t.task_date + 'T00:00:00')
    const todayDate = new Date()
    const nextWeek = addDays(todayDate, 7)
    return taskDate > todayDate && taskDate <= addDays(todayDate, 30) // Next 30 days
  }).sort((a, b) => new Date(a.task_date + 'T00:00:00').getTime() - new Date(b.task_date + 'T00:00:00').getTime())

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.circle_id) return
    
    setSaving(true)

    console.log('Creating task with date:', newTask.task_date)
    console.log('Full newTask object:', newTask)

    try {
      const response = await fetch('/api/tasks/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: newTask.title,
          category: newTask.category,
          details: newTask.details,
          task_date: newTask.task_date,
          start_time: newTask.start_time,
          end_time: newTask.end_time,
          location: newTask.location,
          max_slots: newTask.max_slots
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create task')
      }

      setNewTask({
        title: '',
        category: 'meal',
        details: '',
        task_date: formatDateForDB(new Date()),
        start_time: '',
        end_time: '',
        location: '',
        max_slots: 1
      })
      setShowNewTaskDialog(false)
      
      // Refresh tasks
      const { data: tasksData } = await supabase
        .from('tasks')
        .select(`
          *,
          task_claims:task_claims(
            id,
            claimed_by,
            claimed_at,
            user:users!task_claims_claimed_by_fkey(display_name)
          )
        `)
        .eq('circle_id', user.circle_id)
        .order('task_date', { ascending: true })

      setTasks(tasksData || [])
    } catch (error) {
      console.error('Error creating task:', error)
      toast({
        title: "Error",
        description: `Failed to create task: ${error instanceof Error ? error.message : 'Unknown error'}`,
        variant: "destructive"
      })
    } finally {
      setSaving(false)
    }
  }

  const handleClaimTask = async (taskId: string) => {
    try {
      const response = await fetch('/api/tasks/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task_id: taskId })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to claim task')
      }

      toast({
        title: "Task Claimed!",
        description: "You have successfully claimed this task.",
        variant: "success"
      })
      await fetchData()
    } catch (error) {
      console.error('Error claiming task:', error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : 'Failed to claim task',
        variant: "destructive"
      })
    }
  }

  const handleUnclaimTask = async (taskId: string) => {
    if (!user?.circle_id) return

    try {
      const { error } = await supabase
        .from('task_claims')
        .delete()
        .eq('task_id', taskId)
        .eq('claimed_by', user.id)

      if (error) throw error

      // Refresh tasks
      const { data: tasksData } = await supabase
        .from('tasks')
        .select(`
          *,
          task_claims:task_claims(
            id,
            claimed_by,
            claimed_at,
            user:users!task_claims_claimed_by_fkey(display_name)
          )
        `)
        .eq('circle_id', user.circle_id)
        .order('task_date', { ascending: true })

      setTasks(tasksData || [])
    } catch (error) {
      console.error('Error unclaiming task:', error)
      toast({
        title: "Error",
        description: "Failed to unclaim task",
        variant: "destructive"
      })
    }
  }

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'meal': return '🍽️'
      case 'delivery': return '📦'
      case 'laundry': return '👕'
      case 'ride': return '🚗'
      case 'visit': return '👥'
      case 'meds': return '💊'
      default: return '📋'
    }
  }

  const isTaskClaimed = (taskId: string) => {
    return tasks.find(t => t.id === taskId)?.task_claims?.some((claim) => claim.claimed_by === user?.id) || false
  }

  const getAvailableSlots = (taskId: string) => {
    const task = tasks.find(t => t.id === taskId)
    if (!task) return 0
    return task.max_slots - (task.task_claims?.length || 0)
  }

  const handleUpdateTask = async (taskId: string, updatedData: Record<string, unknown>) => {
    try {
      const response = await fetch('/api/tasks/update', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task_id: taskId,
          ...updatedData
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update task')
      }

      toast({
        title: "Success",
        description: "Task updated successfully!",
        variant: "success"
      })
      await fetchData()
    } catch (error) {
      console.error('Error updating task:', error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : 'Failed to update task',
        variant: "destructive"
      })
    }
  }

  const handleDeleteTask = async (taskId: string) => {
    setDeleteTaskId(taskId)
  }

  const confirmDeleteTask = async () => {
    if (!deleteTaskId) return

    try {
      const response = await fetch(`/api/tasks/delete?task_id=${deleteTaskId}`, {
        method: 'DELETE'
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to delete task')
      }

      toast({
        title: "Success",
        description: "Task deleted successfully!",
        variant: "success"
      })
      await fetchData()
    } catch (error) {
      console.error('Error deleting task:', error)
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : 'Failed to delete task',
        variant: "destructive"
      })
    } finally {
      setDeleteTaskId(null)
    }
  }

  // Calendar navigation functions
  const navigateCalendar = (direction: 'prev' | 'next') => {
    if (calendarView === 'week') {
      setCurrentDate(prev => direction === 'next' ? addWeeks(prev, 1) : subWeeks(prev, 1))
    } else if (calendarView === 'month') {
      setCurrentDate(prev => direction === 'next' ? addMonths(prev, 1) : subMonths(prev, 1))
    } else if (calendarView === 'year') {
      setCurrentDate(prev => direction === 'next' ? addYears(prev, 1) : subYears(prev, 1))
    }
  }

  const goToToday = () => {
    setCurrentDate(new Date())
    setSelectedDate(formatDateForDB(new Date()))
  }

  const getCalendarTitle = () => {
    if (calendarView === 'week') {
      const start = startOfWeek(currentDate)
      const end = endOfWeek(currentDate)
      if (isSameMonth(start, end)) {
        return format(currentDate, 'MMMM yyyy')
      } else {
        return `${format(start, 'MMM d')} - ${format(end, 'MMM d, yyyy')}`
      }
    } else if (calendarView === 'month') {
      return format(currentDate, 'MMMM yyyy')
    } else if (calendarView === 'year') {
      return format(currentDate, 'yyyy')
    }
    return ''
  }

  const generateCalendarDays = () => {
    if (calendarView === 'week') {
      const start = startOfWeek(currentDate)
      const end = endOfWeek(currentDate)
      const days = eachDayOfInterval({ start, end })
      
      // Debug logging for week view
      console.log('GENERATE CALENDAR DAYS (WEEK):', {
        currentDate: currentDate,
        start: start,
        end: end,
        days: days.map(d => formatDateForDB(d))
      })
      
      return days
    } else if (calendarView === 'month') {
      const start = startOfMonth(currentDate)
      const end = endOfMonth(currentDate)
      const startWeek = startOfWeek(start)
      const endWeek = endOfWeek(end)
      return eachDayOfInterval({ start: startWeek, end: endWeek })
    } else if (calendarView === 'year') {
      const start = startOfYear(currentDate)
      const end = endOfYear(currentDate)
      return eachMonthOfInterval({ start, end })
    }
    return []
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Calendar</h1>
          <p className="text-muted-foreground">
            View and manage tasks for your support circle
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard">← Back to Dashboard</Link>
          </Button>
          {canCreateTasks && (
            <Dialog open={showNewTaskDialog} onOpenChange={(open) => {
          console.log('Dialog opening, newTask.task_date:', newTask.task_date)
          setShowNewTaskDialog(open)
        }}>
              <DialogTrigger asChild>
                <Button id="create-task-button">
                  <Plus className="h-4 w-4 mr-2" />
                  New Task
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Create New Task</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreateTask} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="title">Task Title <span className="text-red-500">*</span></Label>
                    <Input
                      id="title"
                      value={newTask.title}
                      onChange={(e) => setNewTask(prev => ({ ...prev, title: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="category">Category</Label>
                    <Select value={newTask.category} onValueChange={(value) => setNewTask(prev => ({ ...prev, category: value }))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_CATEGORIES.map(category => (
                          <SelectItem key={category} value={category}>
                            <span className="mr-2">{getCategoryIcon(category)}</span>
                            {category.charAt(0).toUpperCase() + category.slice(1)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="task_date">Date <span className="text-red-500">*</span></Label>
                      <Input
                        id="task_date"
                        type="date"
                        value={newTask.task_date}
                        onChange={(e) => {
                          console.log('Date input changed:', e.target.value)
                          // Ensure the date is stored as-is without timezone conversion
                          setNewTask(prev => ({ ...prev, task_date: e.target.value }))
                        }}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="max_slots">Slots</Label>
                      <Input
                        id="max_slots"
                        type="number"
                        min="1"
                        value={newTask.max_slots}
                        onChange={(e) => setNewTask(prev => ({ ...prev, max_slots: parseInt(e.target.value) }))}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="start_time">Start Time (Optional)</Label>
                      <Input
                        id="start_time"
                        type="time"
                        value={newTask.start_time}
                        onChange={(e) => setNewTask(prev => ({ ...prev, start_time: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="end_time">End Time (Optional)</Label>
                      <Input
                        id="end_time"
                        type="time"
                        value={newTask.end_time}
                        onChange={(e) => setNewTask(prev => ({ ...prev, end_time: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="location">Location (Optional)</Label>
                    <Input
                      id="location"
                      value={newTask.location}
                      onChange={(e) => setNewTask(prev => ({ ...prev, location: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="details">Details (Optional)</Label>
                    <Textarea
                      id="details"
                      value={newTask.details}
                      onChange={(e) => setNewTask(prev => ({ ...prev, details: e.target.value }))}
                      rows={3}
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1" disabled={saving}>
                      {saving ? 'Creating...' : 'Create Task'}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setShowNewTaskDialog(false)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {/* Caregiver Info */}
      {!canCreateTasks && (
        <Card className="bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <Calendar className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-medium text-blue-900 dark:text-blue-100">Viewing Tasks</h3>
                <p className="text-sm text-blue-700 dark:text-blue-300">
                  As a Caregiver, you can view and claim available tasks. Only patients can create new tasks.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bad Day Alert Banner */}
      {isFilteringUnclaimed && (
        <Alert className="border-orange-200 bg-orange-50">
          <AlertTriangle className="h-4 w-4 text-orange-600" />
          <AlertDescription className="text-orange-800">
            <strong>Bad Day Alert:</strong> Someone in your circle is having a difficult day and could use extra support. 
            Please check the unclaimed tasks below and consider helping out.
          </AlertDescription>
        </Alert>
      )}

      {/* Calendar Navigation */}
      <Card id="calendar-navigation">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Calendar
            </CardTitle>
            <div className="flex items-center gap-2">
              <Select value={calendarView} onValueChange={(value: 'week' | 'month' | 'year') => setCalendarView(value)}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="week">Week</SelectItem>
                  <SelectItem value="month">Month</SelectItem>
                  <SelectItem value="year">Year</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={goToToday}>
                Today
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Navigation Controls */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => navigateCalendar('prev')}>
                ←
              </Button>
              <h3 className="text-lg font-semibold min-w-[200px] text-center">
                {getCalendarTitle()}
              </h3>
              <Button variant="outline" size="sm" onClick={() => navigateCalendar('next')}>
                →
              </Button>
            </div>
          </div>

          {/* Calendar Grid */}
          <div className="space-y-2">
            {calendarView === 'week' && (
              <div className="grid grid-cols-7 gap-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                  <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">
                    {day}
                  </div>
                ))}
                {generateCalendarDays().map(date => {
                  const dateStr = formatDateForDB(date)
                  const isSelected = dateStr === selectedDate
                  
                  // Debug logging for specific dates
                  if (dateStr === '2025-09-21' || dateStr === '2025-09-22' || dateStr === '2025-09-23') {
                    console.log('CALENDAR DATE:', {
                      dateStr,
                      dateObject: date,
                      dateISO: date.toISOString(),
                      dateLocal: date.toLocaleDateString()
                    })
                  }
                  
                  const tasksForThisDate = tasks.filter(t => {
                    // Use direct string comparison for calendar dots too
                    const matches = t.task_date === dateStr
                    if (matches && (t.title === 'ds' || t.title === 'asd')) {
                      console.log('TASK MATCH FOUND:', {
                        taskTitle: t.title,
                        taskDate: t.task_date,
                        calendarDate: dateStr,
                        matches
                      })
                    }
                    return matches
                  })
                  const hasTasks = tasksForThisDate.length > 0
                  const isCurrentDay = isToday(date)
                  
                  return (
                    <div
                      key={dateStr}
                      tabIndex={0}
                      onClick={() => {
                        console.log('Calendar date clicked:', {
                          date: date,
                          dateStr: dateStr,
                          originalDate: date
                        })
                        setSelectedDate(dateStr)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setSelectedDate(dateStr)
                        }
                      }}
                      className={`h-12 flex flex-col items-center justify-center cursor-pointer rounded-md border transition-all duration-200 hover:bg-primary/10 hover:scale-105 focus:outline-none focus:ring-2 focus:ring-primary/50 ${
                        isSelected 
                          ? 'bg-green-600 text-white border-green-600 font-bold shadow-lg' 
                          : isCurrentDay
                          ? 'bg-primary/20 text-primary border-primary font-semibold'
                          : 'bg-background text-foreground border-border'
                      }`}
                    >
                      <div className={`text-sm font-semibold ${isSelected ? 'text-white' : ''}`}>{format(date, 'd')}</div>
                      {hasTasks && (
                        <div className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-primary'}`}>
                          {tasksForThisDate.length > 3 ? '3+' : '●'.repeat(tasksForThisDate.length)}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {calendarView === 'month' && (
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
                  const dateStr = formatDateForDB(date)
                  const isSelected = dateStr === selectedDate
                  const tasksForThisDate = tasks.filter(t => taskDateMatchesCalendarDate(t.task_date, date))
                  const hasTasks = tasksForThisDate.length > 0
                  const isCurrentDay = isToday(date)
                    const isCurrentMonth = isSameMonth(date, currentDate)
                    
                    return (
                      <div
                        key={dateStr}
                        tabIndex={0}
                        onClick={() => {
                        console.log('Calendar date clicked:', {
                          date: date,
                          dateStr: dateStr,
                          originalDate: date
                        })
                        setSelectedDate(dateStr)
                      }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedDate(dateStr)
                          }
                        }}
                        className={`h-12 flex flex-col items-center justify-center cursor-pointer rounded-md border transition-all duration-200 hover:bg-primary/10 hover:scale-105 focus:outline-none focus:ring-2 focus:ring-primary/50 ${
                          isSelected 
                            ? 'bg-green-600 text-white border-green-600 font-bold shadow-lg' 
                            : isCurrentDay
                            ? 'bg-primary/20 text-primary border-primary font-semibold'
                            : 'bg-background text-foreground border-border'
                        } ${!isCurrentMonth ? 'opacity-50' : ''}`}
                      >
                        <div className={`text-sm font-semibold ${isSelected ? 'text-white' : ''}`}>{format(date, 'd')}</div>
                        {hasTasks && (
                          <div className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-primary'}`}>
                            {tasksForThisDate.length > 3 ? '3+' : '●'.repeat(tasksForThisDate.length)}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {calendarView === 'year' && (
              <div className="grid grid-cols-4 gap-4">
                {generateCalendarDays().map(month => {
                  const monthStr = format(month, 'yyyy-MM')
                  const isCurrentMonth = isSameMonth(month, currentDate)
                  const hasTasks = tasks.some(t => t.task_date.startsWith(monthStr))
                  
                  return (
                    <div
                      key={monthStr}
                      tabIndex={0}
                      onClick={() => {
                        setCurrentDate(month)
                        setCalendarView('month')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setCurrentDate(month)
                          setCalendarView('month')
                        }
                      }}
                      className={`h-16 flex flex-col items-center justify-center cursor-pointer rounded-md border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary/50 ${
                        isCurrentMonth 
                          ? 'bg-primary text-white border-primary font-bold' 
                          : 'bg-background text-foreground border-border'
                      }`}
                    >
                      <div className="text-sm font-semibold">{format(month, 'MMM')}</div>
                      {hasTasks && (
                        <div className="text-xs font-bold text-primary">●</div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tasks Overview - 2 Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Selected Date Tasks */}
        <Card id="todays-tasks">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              {selectedDate === formatDateForDB(today) ? "Today's Tasks" : "Tasks for Selected Date"}
            </CardTitle>
            <CardDescription>
              {tasksForSelectedDate.length} task{tasksForSelectedDate.length !== 1 ? 's' : ''} for {selectedDate === formatDateForDB(today) ? format(today, 'EEEE, MMMM d') : format(new Date(selectedDate + 'T00:00:00'), 'EEEE, MMMM d')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {tasksForSelectedDate.length === 0 ? (
              <div className="text-center py-8">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium mb-2">
                  {selectedDate === formatDateForDB(today) ? "No tasks today" : "No tasks for this date"}
                </h3>
                <p className="text-muted-foreground">
                  {selectedDate === formatDateForDB(today) ? "You're all caught up! 🎉" : "Select another date to view tasks"}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {tasksForSelectedDate.map(task => {
                  const claimedSlots = task.task_claims?.length || 0
                  const availableSlots = task.max_slots - claimedSlots
                  const isClaimed = isTaskClaimed(task.id)

                  return (
                    <Card key={task.id} className="border-border/50">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-2xl">{getCategoryIcon((task as TaskWithCategory).category || 'other')}</span>
                            <div>
                              <CardTitle className="text-lg">{task.title}</CardTitle>
                              <CardDescription className="flex items-center gap-2">
                                <Badge 
                                  variant={availableSlots > 0 ? 'default' : 'secondary'}
                                  className="bg-primary text-primary-foreground"
                                >
                                  {claimedSlots}/{task.max_slots} claimed
                                </Badge>
                              </CardDescription>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-3 text-sm">
                          {task.start_time && (
                            <div className="flex items-center gap-1">
                              <Clock className="h-4 w-4" />
                              <span>{task.start_time}{task.end_time ? ` - ${task.end_time}` : ''}</span>
                            </div>
                          )}
                          {task.location && (
                            <div className="flex items-center gap-1">
                              <MapPin className="h-4 w-4" />
                              <span>{task.location}</span>
                            </div>
                          )}
                        </div>

                        {task.description && (
                          <p className="text-sm text-muted-foreground">{task.description}</p>
                        )}
                      </CardHeader>

                      <CardContent className="pt-0">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm text-muted-foreground">
                              {availableSlots} slot{availableSlots !== 1 ? 's' : ''} available
                            </span>
                          </div>

                          <div className="flex gap-2">
                            {user?.role === 'patient' ? (
                              // Patient can edit and delete tasks
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    // TODO: Open edit dialog
                                    const newTitle = prompt('Edit task title:', task.title)
                                    if (newTitle && newTitle !== task.title) {
                                      handleUpdateTask(task.id, { title: newTitle })
                                    }
                                  }}
                                  className="w-auto"
                                >
                                  <Edit className="h-4 w-4 mr-1" />
                                  Edit
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleDeleteTask(task.id)}
                                  className="w-auto text-red-600 hover:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4 mr-1" />
                                  Delete
                                </Button>
                              </>
                            ) : (
                              // Caregivers can claim/unclaim tasks
                              isClaimed ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleUnclaimTask(task.id)}
                                  className="w-auto"
                                >
                                  Unclaim Task
                                </Button>
                              ) : (
                                <Button
                                  id="claim-task-example"
                                  onClick={() => handleClaimTask(task.id)}
                                  disabled={availableSlots === 0}
                                  className="w-auto"
                                >
                                  <CheckCircle className="h-4 w-4 mr-1" />
                                  Claim Task
                                </Button>
                              )
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Upcoming Tasks */}
        <Card id="upcoming-tasks">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Upcoming Tasks
            </CardTitle>
            <CardDescription>
              {upcomingTasks.length} task{upcomingTasks.length !== 1 ? 's' : ''} in the next 30 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            {upcomingTasks.length === 0 ? (
              <div className="text-center py-8">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium mb-2">No upcoming tasks</h3>
                <p className="text-muted-foreground">
                  Create some tasks to get started!
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {upcomingTasks.slice(0, 5).map(task => {
                  const claimedSlots = task.task_claims?.length || 0
                  const availableSlots = task.max_slots - claimedSlots
                  const isClaimed = isTaskClaimed(task.id)
                  // Create date in local timezone to avoid UTC conversion issues
                  const taskDate = new Date(task.task_date + 'T00:00:00')
                  const daysUntil = Math.ceil((taskDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))

                  return (
                    <Card key={task.id} className="border-border/50">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-2xl">{getCategoryIcon((task as TaskWithCategory).category || 'other')}</span>
                            <div>
                              <CardTitle className="text-lg">{task.title}</CardTitle>
                              <CardDescription className="flex items-center gap-2">
                                <Badge variant={availableSlots > 0 ? 'default' : 'secondary'}>
                                  {claimedSlots}/{task.max_slots} claimed
                                </Badge>
                                <Badge variant="outline" className="text-xs">
                                  {daysUntil === 1 ? 'Tomorrow' : `${daysUntil} days`}
                                </Badge>
                              </CardDescription>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-3 text-sm">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            <span>{format(taskDate, 'MMM d, yyyy')}</span>
                          </div>
                          {task.start_time && (
                            <div className="flex items-center gap-1">
                              <Clock className="h-4 w-4" />
                              <span>{task.start_time}{task.end_time ? ` - ${task.end_time}` : ''}</span>
                            </div>
                          )}
                        </div>

                        {task.location && (
                          <div className="flex items-center gap-1 text-sm mb-2">
                            <MapPin className="h-4 w-4" />
                            <span>{task.location}</span>
                          </div>
                        )}

                        {task.description && (
                          <p className="text-sm text-muted-foreground">{task.description}</p>
                        )}
                      </CardHeader>

                      <CardContent className="pt-0">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm text-muted-foreground">
                              {availableSlots} slot{availableSlots !== 1 ? 's' : ''} available
                            </span>
                          </div>

                          <div className="flex gap-2">
                            {isClaimed ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleUnclaimTask(task.id)}
                                className="w-auto"
                              >
                                Unclaim Task
                              </Button>
                            ) : (
                              <Button
                                onClick={() => handleClaimTask(task.id)}
                                disabled={availableSlots === 0}
                                className="w-auto"
                              >
                                Claim Task
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
                {upcomingTasks.length > 5 && (
                  <div className="text-center pt-4">
                    <p className="text-sm text-muted-foreground">
                      And {upcomingTasks.length - 5} more upcoming tasks...
                    </p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}