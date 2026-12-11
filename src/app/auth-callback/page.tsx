"use client"
import { useRouter, useSearchParams } from "next/navigation"
import { trpc } from "../_trpc/client"
import { Loader2 } from "lucide-react"
import { Suspense } from "react"
import { afterSignIn } from "@/lib/redirect"
import { shouldReturnToChat } from "@/lib/pending-question"

const AuthCallback = () => {
    const router = useRouter()

    const searchParams = useSearchParams()
    const origin = searchParams.get('origin')
    const next = afterSignIn(origin)

    const { isError } = trpc.authCallback.useQuery(
        undefined,
        {
            onSuccess: ({ success }) => {
                if (success) {
                    //user is synced to db
                    // sign-in always comes back asking for the dashboard
                    router.push(shouldReturnToChat() ? '/chat' : next)
                }
            },
            onError: (err) => {
                if (err.data?.code === "UNAUTHORIZED") {
                    // a full page load, as sign-in leaves the app for Kinde
                    window.location.replace("/api/auth/login")
                }
            },
            // signed out will not change by asking again; other failures may pass
            retry: (count, err) => err.data?.code !== "UNAUTHORIZED" && count < 10,
            retryDelay: 500
        }
    )

    return (
        <div className="w-full mt-24 flex justify-center px-4 text-center">
            <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-8 w-8 animate-spin text-zinc-800 dark:text-zinc-200" />
                <h3 className="font-semibold text-xl">Setting up your account....</h3>
                <p>You will be redirected automatically.</p>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- sign-in addresses need a full page load */}
                <a href="/api/auth/login" className="text-sm text-blue-600 underline dark:text-blue-400">
                    {isError ? "Something went wrong. Sign in again" : "Not moving? Sign in"}
                </a>
            </div>
        </div>
    )
}

// Next.js requires a Suspense boundary around useSearchParams
const Page = () => (
    <Suspense>
        <AuthCallback />
    </Suspense>
)

export default Page