'use client'

import { useEffect, useState } from 'react'
import { isModelChoice, type ModelChoice } from '@/lib/models'

const MODEL_KEY = 'docusense-model'

/** The model picked to answer, remembered for next time. */
export const useModelChoice = () => {
    const [model, setModelState] = useState<ModelChoice>('fast')

    // read after loading, as the server cannot know it
    useEffect(() => {
        try {
            const saved = localStorage.getItem(MODEL_KEY)
            if (isModelChoice(saved)) setModelState(saved)
        } catch {
            // storage can be blocked: the choice then lasts until the page is closed
        }
    }, [])

    const setModel = (choice: ModelChoice) => {
        setModelState(choice)
        try {
            localStorage.setItem(MODEL_KEY, choice)
        } catch {
            // not remembered, which is fine
        }
    }

    return [model, setModel] as const
}
