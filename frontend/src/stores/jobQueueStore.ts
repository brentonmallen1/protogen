import { create } from 'zustand'
import { useAuthStore } from './authStore'
import { jobsApi } from '../api/client'

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface JobDetails {
  step?: number
  total_steps?: number
}

export interface TrackedJob {
  id: number
  type: string
  status: JobStatus
  progress: number
  stage: string
  details?: JobDetails
  projectId?: number
  projectName?: string
  meshId?: number
  result?: Record<string, unknown>
  error?: string
  createdAt: number
}

export interface Toast {
  id: string
  type: 'success' | 'error' | 'info'
  message: string
  jobId?: number
  createdAt: number
}

interface JobQueueState {
  jobs: TrackedJob[]
  toasts: Toast[]
  websockets: Map<number, WebSocket>

  addJob: (job: Omit<TrackedJob, 'createdAt'>) => void
  removeJob: (jobId: number) => void
  cancelJob: (jobId: number) => Promise<void>
  clearFinishedJobs: () => void

  addToast: (toast: Omit<Toast, 'id' | 'createdAt'>) => void
  removeToast: (toastId: string) => void

  getActiveJobs: () => TrackedJob[]
  getFinishedJobs: () => TrackedJob[]
}

const connectWebSocket = (
  jobId: number,
  token: string | null,
  onMessage: (data: any) => void,
  onClose: () => void
): WebSocket => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.host
  const url = `${protocol}//${host}/ws/jobs/${jobId}${token ? `?token=${token}` : ''}`

  const ws = new WebSocket(url)

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data)
    onMessage(data)
  }

  ws.onclose = onClose
  ws.onerror = onClose

  return ws
}

export const useJobQueueStore = create<JobQueueState>()((set, get) => ({
  jobs: [],
  toasts: [],
  websockets: new Map(),

  addJob: (job) => {
    const trackedJob: TrackedJob = {
      ...job,
      createdAt: Date.now(),
    }

    set((state) => ({
      jobs: [...state.jobs, trackedJob],
    }))

    const token = useAuthStore.getState().token

    const ws = connectWebSocket(
      job.id,
      token,
      (data) => {
        set((state) => {
          const jobs = state.jobs.map((j) => {
            if (j.id !== job.id) return j

            if (data.type === 'progress') {
              return {
                ...j,
                progress: data.progress,
                stage: data.stage || j.stage,
                status: data.status as JobStatus,
                details: data.details || undefined,
              }
            } else if (data.type === 'completion') {
              const isSuccess = data.status === 'completed'
              const newStatus = data.status as JobStatus

              setTimeout(() => {
                get().addToast({
                  type: isSuccess ? 'success' : 'error',
                  message: isSuccess
                    ? `Mesh generation complete${j.projectName ? ` for ${j.projectName}` : ''}`
                    : `Generation failed: ${data.error || 'Unknown error'}`,
                  jobId: job.id,
                })
              }, 0)

              return {
                ...j,
                status: newStatus,
                progress: isSuccess ? 100 : j.progress,
                stage: isSuccess ? 'Complete' : 'Failed',
                result: data.result,
                error: data.error,
              }
            }
            return j
          })
          return { jobs }
        })
      },
      () => {
        const websockets = get().websockets
        websockets.delete(job.id)
        set({ websockets: new Map(websockets) })
      }
    )

    const websockets = get().websockets
    websockets.set(job.id, ws)
    set({ websockets: new Map(websockets) })
  },

  removeJob: (jobId) => {
    const websockets = get().websockets
    const ws = websockets.get(jobId)
    if (ws) {
      ws.close()
      websockets.delete(jobId)
    }

    set((state) => ({
      jobs: state.jobs.filter((j) => j.id !== jobId),
      websockets: new Map(websockets),
    }))
  },

  cancelJob: async (jobId) => {
    try {
      await jobsApi.cancel(jobId)

      const websockets = get().websockets
      const ws = websockets.get(jobId)
      if (ws) {
        ws.close()
        websockets.delete(jobId)
      }

      set((state) => ({
        jobs: state.jobs.map((j) =>
          j.id === jobId
            ? { ...j, status: 'failed' as JobStatus, stage: 'Cancelled', error: 'Cancelled by user' }
            : j
        ),
        websockets: new Map(websockets),
      }))

      get().addToast({
        type: 'info',
        message: 'Job cancelled',
        jobId,
      })
    } catch (err) {
      console.error('Failed to cancel job:', err)
      get().addToast({
        type: 'error',
        message: 'Failed to cancel job',
        jobId,
      })
    }
  },

  clearFinishedJobs: () => {
    const finishedJobs = get().jobs.filter(
      (j) => j.status === 'completed' || j.status === 'failed'
    )

    finishedJobs.forEach((job) => {
      const ws = get().websockets.get(job.id)
      if (ws) ws.close()
    })

    set((state) => ({
      jobs: state.jobs.filter(
        (j) => j.status !== 'completed' && j.status !== 'failed'
      ),
      websockets: new Map(
        [...state.websockets].filter(
          ([id]) => !finishedJobs.some((j) => j.id === id)
        )
      ),
    }))
  },

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const newToast: Toast = {
      ...toast,
      id,
      createdAt: Date.now(),
    }

    set((state) => ({
      toasts: [...state.toasts, newToast],
    }))

    setTimeout(() => {
      get().removeToast(id)
    }, 5000)
  },

  removeToast: (toastId) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== toastId),
    }))
  },

  getActiveJobs: () => {
    return get().jobs.filter(
      (j) => j.status === 'pending' || j.status === 'running'
    )
  },

  getFinishedJobs: () => {
    return get().jobs.filter(
      (j) => j.status === 'completed' || j.status === 'failed'
    )
  },
}))
