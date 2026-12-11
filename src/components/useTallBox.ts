import { useEffect, useState } from 'react'
import type { TextareaHeightChangeMeta } from 'react-textarea-autosize'

/**
 * True once the question needs a second line, when it should get the whole width.
 * It stays so until the box is emptied: going back as soon as the text fitted on
 * one wide line would squeeze it onto two again, over and over.
 */
export const useTallBox = (text: string) => {
    const [isTall, setIsTall] = useState(false)

    useEffect(() => {
        if (!text) setIsTall(false)
    }, [text])

    const onHeightChange = (height: number, { rowHeight }: TextareaHeightChangeMeta) => {
        // one line and its padding is well under two lines
        if (text && height >= rowHeight * 2) setIsTall(true)
    }

    return { isTall, onHeightChange }
}
