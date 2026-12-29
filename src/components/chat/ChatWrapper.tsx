"use client";

import {
    ChevronLeft,
    ChevronLeftCircle,
    ChevronRightCircle,
    Info,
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
import { fileState, PARTLY_INDEXED } from "@/lib/file-state";
import { useIndexing } from "./useIndexing";
import { formatCount, MAX_PDF_CHARS, MAX_PDF_PAGES, MAX_TEXT_CHARS, MAX_UPLOAD_MB } from "@/config/limits";

type FileStatus = {
    status: "PENDING" | "PROCESSING" | "FAILED" | "SUCCESS";
    stage?: string | null;
    reason?: string | null;
    chunksDone?: number | null;
    chunksTotal?: number | null;
};

const PROCESSING_STEPS = ["File uploaded", "Reading the file", "Preparing it for chat", "Ready"];

interface ChatWrapperProps {
    fileId: string;
}

/** Says how far a large file is prepared for search, and that questions can be asked meanwhile. */
const PreparingNotice = ({ done, total }: { done?: number | null; total?: number | null }) => {
    const hasProgress = typeof done === "number" && typeof total === "number" && total > 0;
    const percent = hasProgress ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return (
        <div
            role="status"
            className="mx-2 mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 sm:mx-4 sm:mt-3 sm:py-2 sm:text-sm">
            <p className="flex items-start gap-2">
                <Info className="mt-px h-3.5 w-3.5 shrink-0 sm:mt-0.5 sm:h-4 sm:w-4" />
                <span>
                    {hasProgress
                        ? `Preparing for search: ${done} of ${total} parts. `
                        : "Preparing this file for search. "}
                    {/* a phone has room for the gist; each answer says when it used only part of the file */}
                    <span className="sm:hidden">You can ask now.</span>
                    <span className="hidden sm:inline">You can ask now: answers use the ready parts and say so. It carries on while this page is open.</span>
                </span>
            </p>
            {hasProgress ? (
                <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-amber-200 dark:bg-amber-900 sm:mt-2 sm:h-1.5">
                    <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${percent}%` }} />
                </div>
            ) : null}
        </div>
    );
};

const ChatPanel = ({
    fileId,
    data,
    isLoading,
}: ChatWrapperProps & { data?: FileStatus; isLoading: boolean }) => {
    if (isLoading)
        return (
            <div className="relative flex h-full min-h-0 flex-col bg-zinc-50 dark:bg-zinc-950">
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto pt-4 pb-[calc(var(--chat-input-h,0px)+1rem)]">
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
            <div className="relative flex h-full min-h-0 flex-col bg-zinc-50 dark:bg-zinc-950">
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto pt-4 pb-[calc(var(--chat-input-h,0px)+1rem)]">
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
                                : data.stage === "PICTURE"
                                  ? "Reading the picture: its text and what it shows. Usually under a minute."
                                  : "You can type your question now."}
                        </p>
                    </div>
                </div>

                <ChatInput />
            </div>
        );

    if (data?.status === "FAILED")
        return (
            <div className="relative flex h-full min-h-0 flex-col bg-zinc-50 dark:bg-zinc-950">
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto pt-4 pb-[calc(var(--chat-input-h,0px)+1rem)]">
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                        <XCircle className="h-8 w-8 text-red-500" />
                        <h3 className="font-semibold text-xl">Couldn&apos;t process this file</h3>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            {data.reason ?? 'It may be too large, or damaged.'}
                        </p>
                        <p className='text-zinc-500 dark:text-zinc-400 text-sm'>
                            Files can be up to {MAX_UPLOAD_MB} MB. A PDF can have up to{' '}
                            {formatCount(MAX_PDF_PAGES)} pages and {formatCount(MAX_PDF_CHARS)} characters of
                            text; other files up to {formatCount(MAX_TEXT_CHARS)} characters.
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
        <div className="relative flex h-full min-h-0 flex-col bg-zinc-50 dark:bg-zinc-950">
            <div className="flex min-h-0 flex-1 flex-col">
                {data && fileState({ uploadStatus: data.status, processingStage: data.stage }) === "partial" ? (
                    <PreparingNotice done={data.chunksDone} total={data.chunksTotal} />
                ) : null}
                <Messages target={{ fileId }} />
            </div>

            <ChatInput />
        </div>
    );
};
const ChatWrapper = (props: ChatWrapperProps) => {
    const utils = trpc.useUtils();
    const { data, isLoading } = trpc.getFileUploadStatus.useQuery(
        {
            fileId: props.fileId,
        },
        {
            refetchInterval: (data, query) => {
                // a file still being prepared for search shows how far it is
                if (data?.status === "SUCCESS" && data.stage === PARTLY_INDEXED) return 5000;
                if (data?.status === "SUCCESS" || data?.status === "FAILED") return false;
                // slower after an error, so it recovers when the network does
                return query.state.error ? 5000 : 500;
            },
        }
    );

    // a large file keeps being prepared while its page is open
    const isPartial = data?.status === "SUCCESS" && data.stage === PARTLY_INDEXED;
    useIndexing(props.fileId, isPartial, () => void utils.getFileUploadStatus.invalidate({ fileId: props.fileId }));

    return (
        <ChatContextProvider target={{ fileId: props.fileId }} isReady={data?.status === "SUCCESS"}>
            <ChatPanel {...props} data={data} isLoading={isLoading} />
        </ChatContextProvider>
    );
};

export default ChatWrapper;
