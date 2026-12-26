import { Check, Circle, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Steps before `current` are ticked, `current` is spinning, the rest are waiting. */
const StepList = ({
    steps,
    current,
    className,
}: {
    steps: string[]
    current: number
    className?: string
}) => (
    <ol role='status' className={cn('flex flex-col gap-1.5 text-left text-sm', className)}>
        {steps.map((step, i) => (
            // by place, as a label may change while it is shown (a clock)
            <li key={i} className='flex items-center gap-2'>
                {i < current ? (
                    <Check className='h-4 w-4 shrink-0 text-green-500' />
                ) : i === current ? (
                    <Loader2 className='h-4 w-4 shrink-0 animate-spin text-blue-500' />
                ) : (
                    <Circle className='h-4 w-4 shrink-0 text-zinc-400' />
                )}
                <span className={cn(i > current && 'opacity-50')}>{step}</span>
            </li>
        ))}
    </ol>
)

export default StepList
