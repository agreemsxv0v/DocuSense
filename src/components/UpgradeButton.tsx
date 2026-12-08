"use client"

import { ArrowRight } from 'lucide-react'
import { Button } from './ui/button'
import { trpc } from '@/app/_trpc/client'
import { useToast } from './ui/use-toast'

const UpgradeButton = () => {

    const { toast } = useToast()

    const { mutate: createStripeSession, isLoading } = trpc.createStripeSession.useMutation({
        onSuccess: ({ url }) => {
            window.location.href = url ?? "/dashboard/billing"
        },
        onError: () => {
            toast({ title: 'Payments are not available yet', description: 'The Pro plan cannot be bought at the moment.', variant: 'destructive' })
        },
    })

    return (
        <Button disabled={isLoading} onClick={() => createStripeSession()} className='w-full'>
            Upgrade now <ArrowRight className='h-5 w-5 ml-1.5' />
        </Button>
    )
}

export default UpgradeButton