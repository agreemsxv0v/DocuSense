import FileTabs from '@/components/FileTabs'
import SplitPane from '@/components/SplitPane'
import MultiChatWrapper from '@/components/chat/MultiChatWrapper'
import { db } from '@/db'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { notFound, redirect } from 'next/navigation'

const Page = async ({ params }: { params: Promise<{ chatid: string }> }) => {
    const { chatid } = await params

    const { getUser } = getKindeServerSession()
    const user = await getUser()

    if (!user || !user.id) redirect(`/auth-callback?origin=dashboard/chat/${chatid}`)

    const chat = await db.chat.findFirst({
        where: { id: chatid, userId: user.id },
        include: { files: { select: { id: true, name: true }, orderBy: { createdAt: 'asc' } } },
    })

    if (!chat) notFound()

    return (
        <div className='flex-1 justify-between flex flex-col h-[calc(100dvh-3.5rem)]'>
            <SplitPane
                left={
                    <div className='px-2 py-3 sm:px-6 lg:py-6 lg:pl-8 xl:pl-6'>
                        <FileTabs files={chat.files} />
                    </div>
                }
                right={<MultiChatWrapper chatId={chat.id} />}
                title={chat.files.length === 1 ? chat.files[0]!.name : `${chat.files.length} files`}
            />
        </div>
    )
}

export default Page
