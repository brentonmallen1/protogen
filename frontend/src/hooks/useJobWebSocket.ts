import { useEffect, useRef, useCallback, useState } from 'react'
import { useAuthStore } from '../stores/authStore'

export interface JobProgress {
  type: 'progress' | 'completion'
  job_id: number
  progress: number
  stage: string | null
  status: 'pending' | 'running' | 'completed' | 'failed'
  result?: Record<string, unknown>
  error?: string
}

interface UseJobWebSocketOptions {
  onProgress?: (progress: JobProgress) => void
  onComplete?: (result: Record<string, unknown> | null) => void
  onError?: (error: string) => void
}

export function useJobWebSocket(
  jobId: number | null,
  options: UseJobWebSocketOptions = {}
) {
  const wsRef = useRef<WebSocket | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const [lastProgress, setLastProgress] = useState<JobProgress | null>(null)
  const token = useAuthStore((s) => s.token)
  const optionsRef = useRef(options)
  optionsRef.current = options

  const connect = useCallback(() => {
    if (!jobId || wsRef.current) return

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const url = `${protocol}//${host}/ws/jobs/${jobId}${token ? `?token=${token}` : ''}`

    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      setIsConnected(true)
    }

    ws.onmessage = (event) => {
      const data: JobProgress = JSON.parse(event.data)
      setLastProgress(data)

      if (data.type === 'progress') {
        optionsRef.current.onProgress?.(data)
      } else if (data.type === 'completion') {
        if (data.status === 'completed') {
          optionsRef.current.onComplete?.(data.result ?? null)
        } else if (data.status === 'failed') {
          optionsRef.current.onError?.(data.error ?? 'Unknown error')
        }
      }
    }

    ws.onclose = () => {
      setIsConnected(false)
      wsRef.current = null
    }

    ws.onerror = () => {
      setIsConnected(false)
    }
  }, [jobId, token])

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.send('close')
      wsRef.current.close()
      wsRef.current = null
    }
    setIsConnected(false)
    setLastProgress(null)
  }, [])

  useEffect(() => {
    if (jobId) {
      connect()
    }
    return () => {
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [jobId, connect])

  return {
    isConnected,
    lastProgress,
    disconnect,
  }
}
