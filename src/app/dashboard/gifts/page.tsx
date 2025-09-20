"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Heart, ArrowLeft } from "lucide-react"
import Link from "next/link"

interface Gift {
  id: string
  amount: number
  created_at: string
  sender: {
    display_name: string
  }
}

export default function GiftsPage() {
  const supabase = createClient()
  const [gifts, setGifts] = useState<Gift[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchGifts = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return

        const { data: profile } = await supabase
          .from('users')
          .select('circle_id')
          .eq('id', user.id)
          .single()

        if (!profile || !(profile as Record<string, unknown>).circle_id) return

        const { data: giftsData } = await supabase
          .from('gifts')
          .select(`
            id, amount, created_at,
            sender:users!gifts_sender_id_fkey(display_name)
          `)
          .eq('circle_id', (profile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: false })

        if (giftsData) {
          setGifts(giftsData.map((gift: Record<string, unknown>) => ({
            ...gift,
            sender: Array.isArray(gift.sender) ? gift.sender[0] : gift.sender
          })) as Gift[])
        }
      } catch (error) {
        console.error('Error fetching gifts:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchGifts()
  }, [supabase])

  // Real-time subscriptions for gifts
  useEffect(() => {
    const setupRealtime = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return

        const { data: profile } = await supabase
          .from('users')
          .select('circle_id')
          .eq('id', user.id)
          .single()

        if (!profile || !(profile as Record<string, unknown>).circle_id) return

        console.log('🔄 Setting up real-time subscriptions for gifts page:', (profile as Record<string, unknown>).circle_id)

        // Subscribe to gifts changes
        const giftsChannel = supabase
          .channel('gifts-updates')
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'gifts',
            filter: `circle_id=eq.${(profile as Record<string, unknown>).circle_id}`
          }, (payload) => {
            console.log('💰 New gift detected:', payload.new)
            
            // Get sender info for the new gift
            supabase
              .from('users')
              .select('display_name')
              .eq('id', payload.new.sender_id)
              .single()
              .then(({ data: senderData }) => {
                if (senderData) {
                  const newGift = {
                    ...payload.new,
                    sender: senderData
                  } as unknown as Gift
                  setGifts(prev => [newGift, ...prev])
                }
              })
          })
          .subscribe()

        // Cleanup function
        return () => {
          console.log('🧹 Cleaning up gifts real-time subscriptions')
          supabase.removeChannel(giftsChannel)
        }
      } catch (error) {
        console.error('Error setting up real-time subscriptions:', error)
      }
    }

    setupRealtime()
  }, [supabase])

  const totalGifts = gifts.reduce((sum, gift) => sum + (gift.amount / 100), 0)

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading gifts...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <Heart className="h-8 w-8 text-primary mr-2" />
            <span className="text-2xl font-bold">CareCircle</span>
          </div>
        </div>

        {/* Main Content */}
        <Card className="bg-green-50 border-green-200">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-2xl font-bold">Gifts Received</CardTitle>
              <Button variant="outline" asChild>
                <Link href="/dashboard">
                  ← Back to Dashboard
                </Link>
              </Button>
            </div>
            <CardDescription className="text-center">
              View the generous gifts and support you&apos;ve received from your care circle
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Total Gifts */}
            <div className="text-center">
              <p className="text-4xl font-bold text-green-600">${totalGifts.toFixed(2)}</p>
              <p className="text-muted-foreground">Total gifts received</p>
            </div>

            {/* Recent Gifts */}
            <div>
              <h3 className="text-lg font-semibold mb-4">Recent Gifts</h3>
              {gifts.length === 0 ? (
                <div className="text-center py-8">
                  <Heart className="mx-auto h-16 w-16 text-muted-foreground mb-4" />
                  <p className="text-lg font-medium mb-2">No gifts received yet</p>
                  <p className="text-muted-foreground">
                    Your caregivers can send gifts to show their support
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {gifts.map(gift => (
                    <div key={gift.id} className="flex items-center justify-between p-4 bg-white rounded-lg border">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                          <Heart className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium">{gift.sender.display_name}</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(gift.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold text-green-600">
                          ${(gift.amount / 100).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer Message */}
            <div className="text-center pt-4">
              <div className="flex items-center justify-center space-x-2 text-pink-600">
                <Heart className="h-4 w-4" />
                <p className="text-sm">
                  Gifts from your care circle show their love and support for your journey
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Back to Dashboard Link */}
        <div className="text-center mt-6">
          <Button variant="outline" asChild>
            <Link href="/dashboard">← Back to dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
