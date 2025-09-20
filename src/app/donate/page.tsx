"use client"

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Heart, DollarSign, CheckCircle, HelpCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { format } from 'date-fns'
import Link from 'next/link'


import { useToast } from '@/hooks/use-toast'
const GIFT_AMOUNTS = [
  { value: 1000, label: '$10' },
  { value: 2500, label: '$25' },
  { value: 5000, label: '$50' },
  { value: 10000, label: '$100' },
  { value: 25000, label: '$250' },
]

interface Gift {
  id: string
  amount: number
  created_at: string
  sender_id: string
  circle_id: string
  sender?: {
    display_name: string
  }
}

export default function GiftPage() {
  const { toast } = useToast()

  const [user, setUser] = useState<{ id: string; display_name: string; role: string; circle_id: string; email?: string } | null>(null)
  const [patient, setPatient] = useState<{ id: string; display_name: string; zelle_id?: string; zelle_qr_code_url?: string } | null>(null)
  const [gifts, setGifts] = useState<Gift[]>([])
  const [selectedAmount, setSelectedAmount] = useState<number>(5000)
  const [customAmount, setCustomAmount] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [giftComplete, setGiftComplete] = useState(false)
  const [giftId, setGiftId] = useState('')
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

        // Get patient info for Zelle details
        const { data: patientData } = await supabase
          .from('users')
          .select('id, display_name, zelle_id, zelle_qr_code_url')
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .eq('role', 'patient')
          .single()

        if (patientData) {
          setPatient(patientData)
        }

        // Get gifts
        const { data: giftsData } = await supabase
          .from('gifts')
          .select(`
            *,
            sender:users!gifts_sender_id_fkey(display_name)
          `)
          .eq('circle_id', (userProfile as Record<string, unknown>).circle_id as string)
          .order('created_at', { ascending: false })

        if (giftsData) {
          setGifts(giftsData.map((gift: Record<string, unknown>) => ({
            ...gift,
            sender: Array.isArray(gift.sender) ? gift.sender[0] : gift.sender
          })) as Gift[])
        }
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
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading gifts...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  const isPatient = user.role === 'patient'

  const handleGift = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.circle_id) return
    
    setIsProcessing(true)

    try {
      const amount = customAmount ? parseInt(customAmount) * 100 : selectedAmount
      
      if (!amount || amount < 100) {
        toast({
          title: "Info",
          description: "Please enter a valid amount (minimum $1)",
          variant: "default"
        })
        return
      }

      const { error } = await (supabase as unknown as { from: (table: string) => { insert: (data: Record<string, unknown>) => Promise<{ error: unknown }> } })
        .from('gifts')
        .insert({
          circle_id: user.circle_id,
          sender_id: user.id,
          amount: amount,
          created_at: new Date().toISOString()
        })

      if (error) throw error

      // Send receipt email
      const emailResponse = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: user.email,
          subject: `Thank you for your gift - Receipt #${Date.now()}`,
          html: `
            <h2>Thank You for Your Gift</h2>
            <p>Dear ${user.display_name || user.email},</p>
            <p>Thank you for your generous gift to our care circle. Your support means the world to us.</p>
            <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3>Gift Details</h3>
              <p><strong>Amount:</strong> $${(amount / 100).toFixed(2)}</p>
              <p><strong>Date:</strong> ${format(new Date(), 'PPP')}</p>
              <p><strong>Receipt ID:</strong> ${Date.now()}</p>
            </div>
            <p>Your donation will help support our care circle and ensure we can continue providing assistance to those in need.</p>
            <p>With gratitude,<br>The CareCircle Team</p>
          `
        })
      })

      if (!emailResponse.ok) {
        console.error('Error sending email')
      }

      setGiftId(Date.now().toString())
      setGiftComplete(true)
      
      // Refresh gifts
      const { data: giftsData } = await supabase
        .from('gifts')
        .select(`
          *,
          sender:users!gifts_sender_id_fkey(display_name)
        `)
        .eq('circle_id', user.circle_id)
        .order('created_at', { ascending: false })

      if (giftsData) {
        setGifts(giftsData.map((gift: Record<string, unknown>) => ({
          ...gift,
          sender: Array.isArray(gift.sender) ? gift.sender[0] : gift.sender
        })) as Gift[])
      }
    } catch (error) {
      console.error('Failed to process donation:', error)
      toast({
          title: "Error", 
          description: "Failed to process donation. Please try again.",
          variant: "destructive"
        })
    } finally {
      setIsProcessing(false)
    }
  }

  const totalGifts = gifts.reduce((sum, gift) => sum + gift.amount, 0)

  if (giftComplete) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <Card className="text-center">
            <CardContent className="p-8">
              <CheckCircle className="h-16 w-16 text-green-600 mx-auto mb-4" />
              <h1 className="text-2xl font-bold mb-2">Thank You!</h1>
              <p className="text-muted-foreground mb-6">
                Your donation has been recorded successfully. A receipt has been sent to your email.
              </p>
              <div className="bg-muted p-4 rounded-lg mb-6">
                <p className="text-sm text-muted-foreground">Receipt ID</p>
                <p className="font-mono text-lg">{giftId}</p>
              </div>
              <div className="space-y-2">
                <Button asChild className="w-full">
                  <Link href="/dashboard">Return to Dashboard</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2 mb-8">
          <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <Heart className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-semibold text-foreground">CareCircle</h1>
          </Link>
        </div>

        <Card>
          <CardHeader className="text-center">
            <div className="flex items-center justify-between mb-4">
              <CardTitle className="text-2xl">
                {isPatient ? "Gifts Received" : "Support Our Circle"}
              </CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard">← Back to Dashboard</Link>
                </Button>
              </div>
            </div>
            <CardDescription>
              {isPatient 
                ? "View the generous gifts and support you've received from your care circle"
                : "Your gift helps support our care circle and those in need"
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isPatient ? (
              /* Patient View - Show Gifts Received */
              <div className="space-y-6">
                {/* Total Gifts */}
                <div className="text-center">
                  <div className="text-3xl font-bold text-primary">
                    ${(totalGifts / 100).toFixed(2)}
                  </div>
                  <p className="text-muted-foreground">Total gifts received</p>
                </div>

                {/* Recent Gifts List */}
                <div className="space-y-4">
                  <h3 className="font-medium">Recent Gifts</h3>
                  {gifts.length === 0 ? (
                    <div className="text-center py-8">
                      <Heart className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                      <p className="text-muted-foreground">No gifts received yet</p>
                      <p className="text-sm text-muted-foreground">
                        Your caregivers can send gifts to show their support
                      </p>
                    </div>
                  ) : (
                    gifts.slice(0, 10).map((gift) => (
                      <div key={gift.id} className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
                            <Heart className="h-4 w-4 text-primary" />
                          </div>
                          <div>
                            <p className="font-medium">
                              {gift.sender?.display_name || 'Anonymous'}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {format(new Date(gift.created_at), 'MMM d, yyyy')}
                            </p>
                          </div>
                        </div>
                        <div className="text-lg font-semibold">
                          ${(gift.amount / 100).toFixed(2)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="text-center text-sm text-muted-foreground">
                  <p>
                    💝 Gifts from your care circle show their love and support for your journey
                  </p>
                </div>
              </div>
            ) : (
              /* Caregiver View - Show Gift Form */
              <form id="gift-form" onSubmit={handleGift} className="space-y-6">
                {/* Amount Selection */}
                <div id="amount-selection" className="space-y-3">
                  <Label>Select Amount</Label>
                  <RadioGroup 
                    value={selectedAmount.toString()} 
                    onValueChange={(value) => setSelectedAmount(parseInt(value))}
                  >
                    <div className="grid grid-cols-3 gap-3">
                      {GIFT_AMOUNTS.map((amount) => (
                        <div key={amount.value} className="flex items-center space-x-2">
                          <RadioGroupItem value={amount.value.toString()} id={`amount-${amount.value}`} />
                          <Label htmlFor={`amount-${amount.value}`} className="cursor-pointer">
                            {amount.label}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </RadioGroup>
                </div>

                {/* Custom Amount */}
                <div className="space-y-2">
                  <Label htmlFor="custom-amount">Or enter custom amount</Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="custom-amount"
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder="0.00"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      className="pl-8"
                    />
                  </div>
                </div>

                {/* Gift Summary */}
                <div className="bg-muted p-4 rounded-lg">
                  <h3 className="font-medium mb-2">Gift Summary</h3>
                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span>Amount:</span>
                      <span>${((customAmount ? parseInt(customAmount) * 100 : selectedAmount) / 100).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Total raised:</span>
                      <span>${(totalGifts / 100).toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={isProcessing}>
                  {isProcessing ? 'Processing...' : 'Send Gift'}
                </Button>

                <div className="text-center text-sm text-muted-foreground">
                  <p>
                    This is a demo application. In a real application, this would integrate with 
                    payment processors like Stripe.
                  </p>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="mt-8 text-center">
          <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
            ← Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}
