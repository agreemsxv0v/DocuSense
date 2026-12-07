import { AppRouter } from '@/trpc'
import { inferRouterOutputs } from '@trpc/server'

type RouterOutput = inferRouterOutputs<AppRouter>

type Messages = RouterOutput['getFileMessages']['messages']

type OmitText = Omit<Messages[number], 'text' | 'retrieval'>

type ExtendedText = {
  text: string | JSX.Element
  // not set on the "answering" placeholder
  retrieval?: string | null
}

export type ExtendedMessage = OmitText & ExtendedText
