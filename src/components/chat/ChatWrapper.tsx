"use client";

import {
    ChevronLeft,
    ChevronLeftCircle,
    ChevronRightCircle,
    Loader2,
    XCircle,
} from "lucide-react";

import ChatInput from "./ChatInput";
import { trpc } from "@/app/_trpc/client";
import Messages from "./Messages";
import StepList from "../StepList";
import { buttonVariants } from "../ui/button";
import Link from "next/link";
import { ChatContextProvider } from "./ChatContext";
import { PLANS } from "@/config/stripe";

type FileStatus = {
    status: "PENDING" | "PROCESSING" | "FAILED" | "SUCCESS";
    stage?: string | null;
};

const PROCESSING_STEPS = ["File uploaded", "Reading the file", "Preparing it for chat", "Ready"];

interface ChatWrapperProps {
    fileId: string;
    isSubscribed: boolean;
}

const ChatPanel = ({
    fileId,
    isSubscribed,
    data,
    isLoading,
}: ChatWrapperProps & { data?: FileStatus; isLoading: boolean }) => {
    if (isLoading)
        return (
            <div className="relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2">
                <div className="flex-1 flex justify-center items-center flex-col mb-20">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
                        <h3 className="font-semibold text-xl">Loading...</h3>
                        <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                            We&apos;re preparing your file.
                        </p>
                    </div>
                </div>

                <ChatInput />
            </div>
        );

    if (data?.status === "PROCESSING")
        return (
            <div className="relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2">
                <div className="flex-1 flex justify-center items-center flex-col mb-20">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <h3 className="font-semibold text-xl">Processing file...</h3>
                        <StepList
                            className="my-2"
                            steps={PROCESSING_STEPS}
                            current={data.stage === "INDEXING" ? 2 : 1}
                        />
                        <p className="text-zinc-500 dark:text-zinc-400 text-sm">You can type your question now.</p>
                    </div>
                </div>

                <ChatInput />
            </div>
        );

    if (data?.status === "FAILED")
        return (
            <div className="relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2">
                <div className="flex-1 flex justify-center items-center flex-col mb-20">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <XCircle className="h-8 w-8 text-red-500" />
                        <h3 className="font-semibold text-xl">Couldn&apos;t process this file</h3>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            Your{' '}
                            <span className='font-medium'>
                                {isSubscribed ? 'Pro' : 'Free'}
                            </span>{' '}
                            plan supports up to{' '}
                            {isSubscribed ? "16" : "4"} MB and {' '}
                            {isSubscribed
                                ? PLANS.find((p) => p.name === 'Pro')
                                    ?.pagesPerPdf
                                : PLANS.find((p) => p.name === 'Free')
                                    ?.pagesPerPdf}{' '}
                            pages per PDF, or{' '}
                            {PLANS.find((p) => p.name === (isSubscribed ? 'Pro' : 'Free'))
                                ?.charsPerFile.toLocaleString('en-US')}{' '}
                            characters of text for other files.
                        </p>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            If yours is within these limits, the file may be damaged
                            or processing failed. Please try again.
                        </p>
                        <div className="flex flex-wrap justify-center">
                            <Link
                                href="/dashboard"
                                className={`
                                    ${buttonVariants({
                                    variant: "secondary",
                                    className: "mt-4 mr-4",
                                })}
                                hover:text-red-600
                            `}
                            >
                                <ChevronLeftCircle className="h-3 w-3 mr-1.5" />
                                Back
                            </Link>
                            <Link
                                href="/pricing"
                                className={`
                                ${buttonVariants({
                                    variant: "secondary",
                                    className: "mt-4",
                                })}
                                text-green-500 hover:text-green-600
                            `}
                            >
                                Check our Plan
                                <ChevronRightCircle className="h-3 w-3 ml-1.5" />
                            </Link>
                        </div>
                    </div>
                </div>

                <ChatInput isDisabled />
            </div>
        );

    return (
        <div className="relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2">
            <div className="flex-1 justify-between flex flex-col mb-20">
                <Messages target={{ fileId }} />
            </div>

            <ChatInput />
        </div>
    );
};
const ChatWrapper = (props: ChatWrapperProps) => {
    const { data, isLoading } = trpc.getFileUploadStatus.useQuery(
        {
            fileId: props.fileId,
        },
        {
            refetchInterval: (data) =>
                data?.status === "SUCCESS" || data?.status === "FAILED" ? false : 500,
        }
    );

    return (
        <ChatContextProvider target={{ fileId: props.fileId }} isReady={data?.status === "SUCCESS"}>
            <ChatPanel {...props} data={data} isLoading={isLoading} />
        </ChatContextProvider>
    );
};

export default ChatWrapper;
