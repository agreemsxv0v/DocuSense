import { useContext } from 'react'
import { Brain, Check, ChevronDown, Zap } from 'lucide-react'
import { MODELS, type ModelChoice } from '@/lib/models'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { ChatContext } from './ChatContext'

const ICONS = { fast: Zap, smart: Brain }

/** Which model answers the next question. */
const ModelPicker = () => {
    const { model, setModel } = useContext(ChatContext)

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label='choose the model'
                className='flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-blue-500 dark:text-zinc-200 dark:hover:bg-zinc-800'>
                <span className='h-2 w-2 shrink-0 rounded-full bg-blue-500' />
                <span>
                    <span className='font-medium'>{MODELS[model].label}</span>
                    {/* no room for the name on a phone: the menu has it */}
                    <span className='hidden text-zinc-500 dark:text-zinc-400 sm:inline'> ({MODELS[model].shortName})</span>
                </span>
                <ChevronDown className='h-3.5 w-3.5 shrink-0' />
            </DropdownMenuTrigger>
            <DropdownMenuContent side='top' align='end' className='max-w-[calc(100vw-2rem)]'>
                {(Object.keys(MODELS) as ModelChoice[]).map((choice) => {
                    const { label, name, about } = MODELS[choice]
                    const ChoiceIcon = ICONS[choice]
                    return (
                        <DropdownMenuItem
                            key={choice}
                            onSelect={() => setModel(choice)}
                            className='cursor-pointer items-start gap-2'>
                            <ChoiceIcon className='mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400' />
                            <span className='min-w-0 flex-1'>
                                <span className='block text-sm'>
                                    <span className='font-medium'>{label}</span> ({name})
                                </span>
                                <span className='block text-xs text-zinc-500 dark:text-zinc-400'>{about}</span>
                            </span>
                            <Check className={`mt-0.5 h-4 w-4 shrink-0 ${choice === model ? '' : 'invisible'}`} />
                        </DropdownMenuItem>
                    )
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

export default ModelPicker
