import { Fragment } from 'react'

// only http(s) addresses become links
const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/

/** Plain text with its web addresses turned into links that open in a new tab. */
const Linkify = ({ text }: { text: string }) => (
    <>
        {text.split(URL_PATTERN).map((part, i) => {
            // split() puts the matched addresses at the odd positions
            if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>

            const rest = part.match(TRAILING_PUNCTUATION)?.[0] ?? ''
            const url = part.slice(0, part.length - rest.length)
            return (
                <Fragment key={i}>
                    <a
                        href={url}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='text-blue-600 underline dark:text-blue-400'>
                        {url}
                    </a>
                    {rest}
                </Fragment>
            )
        })}
    </>
)

export default Linkify
