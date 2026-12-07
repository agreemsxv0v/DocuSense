import { z } from 'zod'

// a question is about one file, or about a chat covering several
export const SendMessageValidator = z
    .object({
        fileId: z.string().optional(),
        chatId: z.string().optional(),
        message: z.string(),
    })
    .refine((body) => Boolean(body.fileId) !== Boolean(body.chatId), {
        message: 'Give either fileId or chatId',
    })
