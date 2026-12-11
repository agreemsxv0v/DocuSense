
import DocumentViewer from "@/components/DocumentViewer"
import PdfRenderer from "@/components/PdfRenderer"
import SplitPane from "@/components/SplitPane"
import ChatWrapper from "@/components/chat/ChatWrapper"
import { db } from "@/db"
import { getExtension } from "@/lib/documents"
import { getUserSubscriptionPlan } from "@/lib/stripe"
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { notFound, redirect } from "next/navigation"


interface PageProps {
    params: Promise<{
        fileid: string
    }>
}

const Page = async ({ params }: PageProps) => {
    //retreive the file id
    const { fileid } = await params


    const { getUser } = getKindeServerSession()
    const user = await getUser() // await is important

    if (!user || !user.id) {
        redirect(`/auth-callback?origin=dashboard/${fileid}`)
    }

    // fetched together, so the page waits only as long as the slower one
    const [file, plan] = await Promise.all([
        db.file.findFirst({
            where: {
                id: fileid,
                userId: user.id,
            },
        }),
        getUserSubscriptionPlan(),
    ])

    if (!file) notFound()
    const extension = getExtension(file.name) ?? "pdf"
    // through this site, which is quicker on some networks than the storage itself
    const fileUrl = `/api/file/${file.id}`

    return (
        <div className='flex-1 justify-between flex flex-col h-[calc(100dvh-3.5rem)]'>
            <SplitPane
                left={
                    <div className='px-2 py-3 sm:px-6 lg:py-6 lg:pl-8 xl:pl-6'>
                        {extension === "pdf" ? (
                            <PdfRenderer url={fileUrl} />
                        ) : (
                            <DocumentViewer url={fileUrl} extension={extension} />
                        )}
                    </div>
                }
                right={<ChatWrapper isSubscribed={plan.isSubscribed} fileId={file.id} />}
            />
        </div>
    )

}

export default Page