import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { type FeedbackTone, type FeedbackValue } from '../components/common/Feedback'
import { useToast } from '../components/common/Toast'

export function useAction() {
  const client = useQueryClient()
  const toast = useToast()
  const [feedback, setFeedbackState] = useState<FeedbackValue | undefined>(undefined)
  const mutation = useMutation({ mutationFn: (run: () => Promise<unknown>) => run() })

  function setFeedback(
    message: string,
    tone: FeedbackTone = 'error',
    showToast = tone === 'success',
  ) {
    if (!message) {
      setFeedbackState(undefined)
      return
    }
    if (tone === 'success') {
      setFeedbackState(undefined)
      toast(message, 'success')
      return
    }
    setFeedbackState({ message, tone: 'error' })
    if (showToast) toast(message, 'error')
  }

  async function run<T>(work: () => Promise<T>, success = '') {
    setFeedbackState(undefined)
    try {
      const result = (await mutation.mutateAsync(work)) as T
      await client.invalidateQueries()
      if (success) {
        toast(success, 'success')
      }
      return result
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Something went wrong.'
      setFeedbackState({ message: msg, tone: 'error' })
      toast(msg, 'error')
      return undefined
    }
  }

  return { run, feedback, pending: mutation.isPending, setFeedback }
}
export type Action = ReturnType<typeof useAction>
