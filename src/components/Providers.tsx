'use client'

import { PropsWithChildren, useState } from "react"
import {
    MutationCache,
    QueryCache,
    QueryClient,
    QueryClientProvider,
} from '@tanstack/react-query'
import { trpc } from "@/app/_trpc/client"
import { httpBatchLink } from "@trpc/client"
import { absoluteUrl } from "@/lib/utils"

const isSignedOut = (error: unknown) =>
    (error as { data?: { code?: string } } | null)?.data?.code === 'UNAUTHORIZED'

// the login can expire while a page is open; without this, pages just look empty
const signInIfExpired = (error: unknown) => {
    if (isSignedOut(error)) window.location.replace('/api/auth/login')
}

const Providers = ({ children }: PropsWithChildren) => {
    const [queryClient] = useState(
        () =>
            new QueryClient({
                queryCache: new QueryCache({ onError: signInIfExpired }),
                mutationCache: new MutationCache({ onError: signInIfExpired }),
                defaultOptions: {
                    queries: { retry: (count, error) => !isSignedOut(error) && count < 3 },
                },
            })
    )
    const [trpcClient] = useState(() =>
        trpc.createClient({
            links: [
                httpBatchLink({
                    url: absoluteUrl("/api/trpc"),
                }),
            ],
        })
    )
    return (
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        </trpc.Provider>
    )
}

export default Providers