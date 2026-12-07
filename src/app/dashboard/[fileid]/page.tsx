
import DocumentViewer from "@/components/DocumentViewer"
import PdfRenderer from "@/components/PdfRenderer"
import ChatWrapper from "@/components/chat/ChatWrapper"
import { db } from "@/db"
import { getExtension } from "@/lib/documents"
import { getUserSubscriptionPlan } from "@/lib/stripe"
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { notFound, redirect } from "next/navigation"


interface PageProps {
    params: {
        fileid: string
    }
}

const Page = async ({ params }: PageProps) => {
    //retreive the file id
    const { fileid } = params


    const { getUser } = getKindeServerSession()
    const user = await getUser() // await is important

    if (!user || !user.id) {
        redirect(`/auth-callback?origin=dashboard/${fileid}`)
    }

    //make database call
    const file = await db.file.findFirst({
        where: {
            id: fileid,
            userId: user.id,
        },
    })

    if (!file) notFound()

    const plan = await getUserSubscriptionPlan()
    const extension = getExtension(file.name) ?? "pdf"

    return (
        <div className='flex-1 justify-between flex flex-col h-[calc(100vh-3.5rem)]'>
            <div className='mx-auto w-full max-w-8xl grow lg:flex xl:px-2'>
                {/* Left sidebar & main wrapper */}
                <div className='min-w-0 flex-1 xl:flex'>
                    <div className='min-w-0 px-4 py-6 sm:px-6 lg:pl-8 xl:flex-1 xl:pl-6'>
                        {/* Main area */}
                        {extension === "pdf" ? (
                            <PdfRenderer url={file.url} />
                        ) : (
                            <DocumentViewer url={file.url} extension={extension} />
                        )}
                    </div>
                </div>

                <div className='h-[75vh] shrink-0 flex-[0.75] border-t border-gray-200 lg:h-auto lg:w-96 lg:border-l lg:border-t-0'>
                    <ChatWrapper isSubscribed={plan.isSubscribed} fileId={file.id} />

                </div>
            </div>
        </div>
    )

}

export default Page