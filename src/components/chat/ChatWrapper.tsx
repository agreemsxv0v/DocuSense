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
    reason?: string | null;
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
                <div className="flex-1 flex justify-center items-center flex-col mb-28 sm:mb-20">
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
                <div className="flex-1 flex justify-center items-center flex-col mb-28 sm:mb-20">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <h3 className="font-semibold text-xl">Processing file...</h3>
                        <StepList
                            className="my-2"
                            steps={PROCESSING_STEPS}
                            current={data.stage === "INDEXING" ? 2 : 1}
                        />
                        <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                            {data.stage === "OCR"
                                ? "This looks like a scan, so reading it takes longer. A minute or two for a few pages."
                                : "You can type your question now."}
                        </p>
                    </div>
                </div>

                <ChatInput />
            </div>
        );

    const plan = PLANS.find((p) => p.name === (isSubscribed ? "Pro" : "Free"))!;

    if (data?.status === "FAILED")
        return (
            <div className="relative min-h-full bg-zinc-50 dark:bg-zinc-950 flex flex-col justify-between gap-2">
                <div className="flex-1 flex justify-center items-center flex-col mb-28 sm:mb-20">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <XCircle className="h-8 w-8 text-red-500" />
                        <h3 className="font-semibold text-xl">Couldn&apos;t process this file</h3>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            {data.reason ?? 'It may be too large for your plan, or damaged.'}
                        </p>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            Your{' '}
                            <span className='font-medium'>{plan.name}</span>{' '}
                            plan supports files up to {isSubscribed ? '16' : '5'} MB and{' '}
                            {plan.pagesPerPdf} pages per PDF, or{' '}
                            {plan.charsPerFile.toLocaleString('en-US')} characters
                            of text for other files.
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
                                href="/support"
                                className={`
                                ${buttonVariants({
                                    variant: "secondary",
                                    className: "mt-4",
                                })}
                                text-green-500 hover:text-green-600
                            `}
                            >
                                Support DocuSense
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
            <div className="flex-1 justify-between flex flex-col mb-28 sm:mb-20">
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
            refetchInterval: (data, query) => {
                if (data?.status === "SUCCESS" || data?.status === "FAILED") return false;
                // slower after an error, so it recovers when the network does
                return query.state.error ? 5000 : 500;
            },
        }
    );

    return (
        <ChatContextProvider target={{ fileId: props.fileId }} isReady={data?.status === "SUCCESS"}>
            <ChatPanel {...props} data={data} isLoading={isLoading} />
        </ChatContextProvider>
    );
};

export default ChatWrapper;
