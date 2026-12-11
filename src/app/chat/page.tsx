import { redirect } from 'next/navigation'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import NewChat from '@/components/NewChat'
import { db } from '@/db'
import { getUserSubscriptionPlan } from '@/lib/stripe'

export const metadata = { title: 'New chat | DocuSense' }

const RECENT = 4

// open to visitors too: they are asked to sign in when they add a file
const Page = async () => {
    const { getUser } = getKindeServerSession()
    const user = await getUser()

    if (!user?.id) return <NewChat isSignedIn={false} isSubscribed={false} recent={[]} />

    // someone signing in for the first time is not saved yet
    const dbUser = await db.user.findFirst({ where: { id: user.id } })
    if (!dbUser) redirect('/auth-callback?origin=chat')

    const [plan, recent] = await Promise.all([
        getUserSubscriptionPlan(),
        db.file.findMany({
            where: { userId: user.id, uploadStatus: 'SUCCESS' },
            orderBy: { createdAt: 'desc' },
            take: RECENT,
            select: { id: true, name: true },
        }),
    ])

    return <NewChat isSignedIn isSubscribed={plan.isSubscribed} recent={recent} />
}

export default Page
