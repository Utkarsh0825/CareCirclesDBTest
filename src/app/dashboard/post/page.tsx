"use client"

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Badge } from '@/components/ui/badge'
import { Send, MessageSquare, Heart, AlertCircle, CheckCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { format } from 'date-fns'
import { MOOD_STATUS } from '@/lib/constants'

import { useToast } from '@/hooks/use-toast'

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

interface Post {
  id: string
  content: string
  type: 'update' | 'gratitude' | 'request'
  mood?: 'great' | 'good' | 'okay' | 'tough' | 'bad'
  created_at: string
  author: {
    display_name: string
    avatar_url?: string
  }
}

const MOOD_OPTIONS = [
  { value: 'great', label: 'Great', emoji: '😊', color: 'text-green-600' },
  { value: 'good', label: 'Good', emoji: '🙂', color: 'text-green-500' },
  { value: 'okay', label: 'Okay', emoji: '😐', color: 'text-yellow-500' },
  { value: 'tough', label: 'Tough', emoji: '😔', color: 'text-orange-500' },
  { value: 'bad', label: 'Bad', emoji: '😢', color: 'text-red-500' }
]

const POST_TYPES = [
  { value: 'update', label: 'Daily Update', description: 'Share how you\'re feeling today' },
  { value: 'gratitude', label: 'Gratitude', description: 'Express thanks to your care circle' },
  { value: 'request', label: 'Request Help', description: 'Ask for specific assistance' }
]

export default function PostPage() {
  const { toast } = useToast()

  const [content, setContent] = useState('')
  const [postType, setPostType] = useState<'update' | 'gratitude' | 'request'>('update')
  const [mood, setMood] = useState<'great' | 'good' | 'okay' | 'tough' | 'bad'>('good')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [recentPosts, setRecentPosts] = useState<Post[]>([])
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

        // Get recent posts from the circle
        const { data: postsData } = await supabase
          .from('patient_updates')
          .select(`
            id, content, type, mood, created_at,
            author:users!patient_updates_author_id_fkey(display_name, avatar_url)
          `)
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: false })
          .limit(10)

        if (postsData) {
          setRecentPosts(postsData.map((post: Record<string, unknown>) => ({
            ...post,
            author: Array.isArray(post.author) ? post.author[0] : post.author
          })) as Post[])
        }
      } catch (error) {
        console.error('Error fetching data:', error)
      }
    }

    fetchData()
  }, [supabase])

  // Real-time subscriptions for patient updates
  useEffect(() => {
    if (!user?.circle_id) return

    console.log('🔄 Setting up real-time subscriptions for post page:', user.circle_id)

    // Subscribe to patient updates changes
    const postsChannel = supabase
      .channel('post-updates')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'patient_updates',
        filter: `circle_id=eq.${user.circle_id}`
      }, (payload) => {
        console.log('📝 New patient update detected:', payload.new)
        
        // Get author info for the new post
        supabase
          .from('users')
          .select('display_name, avatar_url')
          .eq('id', payload.new.patient_id)
          .single()
          .then(({ data: authorData }) => {
            if (authorData) {
              const newPost: Post = {
                id: (payload.new as Record<string, unknown>).id as string,
                content: (payload.new as Record<string, unknown>).content as string,
                type: (payload.new as Record<string, unknown>).type as 'update' | 'gratitude' | 'request',
                mood: (payload.new as Record<string, unknown>).mood as 'great' | 'good' | 'okay' | 'tough' | 'bad' | undefined,
                created_at: (payload.new as Record<string, unknown>).created_at as string,
                author: authorData
              }
              setRecentPosts(prev => [newPost, ...prev.slice(0, 9)]) // Keep only 10 most recent
            }
          })
      })
      .subscribe()

    // Cleanup function
    return () => {
      console.log('🧹 Cleaning up post page real-time subscriptions')
      supabase.removeChannel(postsChannel)
    }
  }, [user?.circle_id, supabase])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.circle_id || !content.trim()) return

    setIsSubmitting(true)
    try {
      const { error } = await (supabase as unknown as { from: (table: string) => { insert: (data: Record<string, unknown>) => Promise<{ error: unknown }> } })
        .from('patient_updates')
        .insert({
          circle_id: user.circle_id,
          author_id: user.id,
          content: content.trim(),
          type: postType,
          mood: postType === 'update' ? mood : null,
          created_at: new Date().toISOString()
        })

      if (error) throw error

      // Send bad day alert if mood is tough or bad
      if (postType === 'update' && (mood === 'tough' || mood === 'bad')) {
        try {
          await fetch('/api/notifications/bad-day', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              circleId: user.circle_id,
              patientName: user.display_name,
              mood: mood,
              content: content.trim()
            })
          })
        } catch (alertError) {
          console.error('Error sending bad day alert:', alertError)
        }
      }

      // Refresh posts
      const { data: postsData } = await supabase
        .from('patient_updates')
        .select(`
          id, content, type, mood, created_at,
          author:users!patient_updates_author_id_fkey(display_name, avatar_url)
        `)
        .eq('circle_id', user.circle_id)
        .order('created_at', { ascending: false })
        .limit(10)

      if (postsData) {
        setRecentPosts(postsData.map((post: Record<string, unknown>) => ({
          ...post,
          author: Array.isArray(post.author) ? post.author[0] : post.author
        })) as Post[])
      }

      setContent('')
      setPostType('update')
      setMood('good')
      toast({
          title: "Success",
          description: "Post shared successfully!",
          variant: "success"
        })
    } catch (error) {
      console.error('Error creating post:', error)
      toast({
          title: "Error", 
          description: "Failed to share post",
          variant: "destructive"
        })
    } finally {
      setIsSubmitting(false)
    }
  }

  const getMoodEmoji = (moodValue: string) => {
    const mood = MOOD_OPTIONS.find(m => m.value === moodValue)
    return mood ? mood.emoji : '😐'
  }

  const getMoodColor = (moodValue: string) => {
    const mood = MOOD_OPTIONS.find(m => m.value === moodValue)
    return mood ? mood.color : 'text-gray-500'
  }

  if (!user) return null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">Share an Update</h1>
          <p className="text-muted-foreground">
            {user.role === 'patient' 
              ? "Let your care circle know how you're doing"
              : "Share updates and messages with your care circle"
            }
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard">← Back to Dashboard</Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Post Form */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              Create New Post
            </CardTitle>
            <CardDescription>
              Share your thoughts, feelings, or requests with your care circle
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Post Type */}
              <div className="space-y-3">
                <Label>Post Type</Label>
                  <RadioGroup value={postType} onValueChange={(value) => setPostType(value as 'update' | 'gratitude' | 'request')}>
                  {POST_TYPES.map((type) => (
                    <div key={type.value} className="flex items-center space-x-2">
                      <RadioGroupItem value={type.value} id={type.value} />
                      <Label htmlFor={type.value} className="cursor-pointer">
                        <div>
                          <div className="font-medium">{type.label}</div>
                          <div className="text-sm text-muted-foreground">{type.description}</div>
                        </div>
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </div>

              {/* Mood Selection (for updates) */}
              {postType === 'update' && (
                <div className="space-y-3">
                  <Label>How are you feeling?</Label>
                  <RadioGroup value={mood} onValueChange={(value) => setMood(value as 'great' | 'good' | 'okay' | 'tough' | 'bad')}>
                    <div className="grid grid-cols-5 gap-2">
                      {MOOD_OPTIONS.map((moodOption) => (
                        <div key={moodOption.value} className="flex flex-col items-center space-y-1">
                          <RadioGroupItem 
                            value={moodOption.value} 
                            id={moodOption.value}
                            className="peer sr-only"
                          />
                          <Label 
                            htmlFor={moodOption.value} 
                            className="cursor-pointer flex flex-col items-center space-y-1 p-2 rounded-lg border-2 border-transparent peer-checked:border-primary hover:bg-muted"
                          >
                            <span className="text-2xl">{moodOption.emoji}</span>
                            <span className="text-xs text-center">{moodOption.label}</span>
                          </Label>
                        </div>
                      ))}
                    </div>
                  </RadioGroup>
                </div>
              )}

              {/* Content */}
              <div className="space-y-2">
                <Label htmlFor="content">Message</Label>
                <Textarea
                  id="content"
                  placeholder={
                    postType === 'update' 
                      ? "How are you feeling today? What's on your mind?"
                      : postType === 'gratitude'
                      ? "Express your gratitude to your care circle..."
                      : "What kind of help do you need?"
                  }
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={6}
                  required
                />
              </div>

              {/* Submit Button */}
              <Button type="submit" className="w-full" disabled={isSubmitting || !content.trim()}>
                {isSubmitting ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Sharing...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Share Post
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Recent Posts */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="h-5 w-5" />
              Recent Posts
            </CardTitle>
            <CardDescription>
              Latest updates from your care circle
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentPosts.length > 0 ? (
              <div className="space-y-4">
                {recentPosts.map((post) => (
                  <div key={post.id} className="p-4 border rounded-lg">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <span className="font-medium">{post.author?.display_name}</span>
                        <Badge variant="outline" className="text-xs">
                          {POST_TYPES.find(t => t.value === post.type)?.label}
                        </Badge>
                        {post.mood && (
                          <span className={`text-lg ${getMoodColor(post.mood)}`}>
                            {getMoodEmoji(post.mood)}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(post.created_at), 'MMM d, h:mm a')}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                      {post.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium mb-2">No Posts Yet</h3>
                <p className="text-muted-foreground">
                  Be the first to share an update with your care circle
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
