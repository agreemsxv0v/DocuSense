import { z } from 'zod'

// a question is about one file, or about a chat covering several
export const SendMessageValidator = z
    .object({
        fileId: z.string().optional(),
        chatId: z.string().optional(),
        message: z.string(),
        /** work the answer out again, even if it has been asked before */
        fresh: z.boolean().optional(),
        model: z.enum(['fast', 'smart']).optional(),
        /** an earlier question of the same chat that got no answer, asked again in its place */
        replaces: z.string().optional(),
    })
    .refine((body) => Boolean(body.fileId) !== Boolean(body.chatId), {
        message: 'Give either fileId or chatId',
    })
