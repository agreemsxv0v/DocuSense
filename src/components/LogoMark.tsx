import { useId } from 'react'

const BUBBLE =
    'M8 2h16a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H14l-7 5v-5.1A6 6 0 0 1 2 20V8a6 6 0 0 1 6-6Z'
const LINES = 'M9 9h14M9 14h14M9 19h8'

/** A speech bubble with lines of text, shaded to look solid. */
const LogoMark = ({ className }: { className?: string }) => {
    // gradients are found by id, which has to differ for each copy on the page
    const id = useId()

    return (
        <svg viewBox='0 0 34 34' className={className} aria-hidden='true'>
            <defs>
                <linearGradient id={`${id}face`} x1='0' y1='0' x2='1' y2='1'>
                    <stop offset='0' stopColor='#7dd3fc' />
                    <stop offset='0.45' stopColor='#3b82f6' />
                    <stop offset='1' stopColor='#4338ca' />
                </linearGradient>
                <linearGradient id={`${id}side`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#1d4ed8' />
                    <stop offset='1' stopColor='#1e1b4b' />
                </linearGradient>
                <linearGradient id={`${id}shine`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='white' stopOpacity='0.55' />
                    <stop offset='1' stopColor='white' stopOpacity='0' />
                </linearGradient>
            </defs>

            {/* the thickness: copies stepped down and to the right */}
            {[2.5, 2.25, 2, 1.75, 1.5, 1.25, 1, 0.75, 0.5, 0.25].map((depth) => (
                <path
                    key={depth}
                    d={BUBBLE}
                    transform={`translate(${depth} ${depth})`}
                    fill={`url(#${id}side)`}
                />
            ))}
            <path d={BUBBLE} fill={`url(#${id}face)`} />
            {/* light catching the top */}
            <path
                d='M8 3.2h16a4.8 4.8 0 0 1 4.8 4.8v3.5C22 9.5 12 11 3.2 16V8A4.8 4.8 0 0 1 8 3.2Z'
                fill={`url(#${id}shine)`}
            />
            <path d={LINES} transform='translate(0.6 0.8)' fill='none' stroke='#1e1b4b' strokeOpacity='0.45' strokeWidth='2.5' strokeLinecap='round' />
            <path d={LINES} fill='none' stroke='white' strokeWidth='2.5' strokeLinecap='round' />
        </svg>
    )
}

export default LogoMark
