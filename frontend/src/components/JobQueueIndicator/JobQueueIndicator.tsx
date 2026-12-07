import { useState, useRef, useEffect } from 'react'
import { useJobQueueStore, TrackedJob } from '../../stores/jobQueueStore'
import styles from './JobQueueIndicator.module.css'

function JobItem({ job, onRemove, onCancel }: { job: TrackedJob; onRemove: () => void; onCancel: () => void }) {
  const isActive = job.status === 'pending' || job.status === 'running'
  const isSuccess = job.status === 'completed'
  const isFailed = job.status === 'failed'

  return (
    <div className={`${styles.jobItem} ${styles[job.status]}`}>
      <div className={styles.jobHeader}>
        <span className={styles.jobType}>
          {job.type === 'generate_mesh' ? 'Mesh Generation' : job.type}
        </span>
        {isActive ? (
          <button
            className={styles.cancelBtn}
            onClick={onCancel}
            aria-label="Cancel job"
            title="Cancel"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
            </svg>
          </button>
        ) : (
          <button
            className={styles.removeBtn}
            onClick={onRemove}
            aria-label="Remove job"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {job.projectName && (
        <span className={styles.projectName}>{job.projectName}</span>
      )}

      {isActive && (
        <div className={styles.progressContainer}>
          <div className={styles.progressBar}>
            <div
              className={styles.progressFill}
              style={{ width: `${job.progress}%` }}
            />
          </div>
          <span className={styles.progressText}>
            {job.stage || `${job.progress}%`}
          </span>
        </div>
      )}

      {isSuccess && (
        <span className={styles.statusText}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M20 6L9 17l-5-5" />
          </svg>
          Complete
        </span>
      )}

      {isFailed && (
        <span className={styles.statusText}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
          {job.error || 'Failed'}
        </span>
      )}
    </div>
  )
}

export default function JobQueueIndicator() {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const jobs = useJobQueueStore((s) => s.jobs)
  const removeJob = useJobQueueStore((s) => s.removeJob)
  const cancelJob = useJobQueueStore((s) => s.cancelJob)
  const clearFinishedJobs = useJobQueueStore((s) => s.clearFinishedJobs)
  const getActiveJobs = useJobQueueStore((s) => s.getActiveJobs)
  const getFinishedJobs = useJobQueueStore((s) => s.getFinishedJobs)

  const activeJobs = getActiveJobs()
  const finishedJobs = getFinishedJobs()
  const hasJobs = jobs.length > 0
  const hasActiveJobs = activeJobs.length > 0

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  if (!hasJobs) return null

  return (
    <div className={styles.container} ref={dropdownRef}>
      <button
        className={`${styles.trigger} ${hasActiveJobs ? styles.active : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        {hasActiveJobs ? (
          <>
            <div className={styles.spinnerSmall} />
            <span className={styles.count}>{activeJobs.length}</span>
          </>
        ) : (
          <>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L2 7l10 5 10-5-10-5z" />
              <path d="M2 17l10 5 10-5" />
              <path d="M2 12l10 5 10-5" />
            </svg>
            <span className={styles.count}>{finishedJobs.length}</span>
          </>
        )}
      </button>

      {isOpen && (
        <div className={styles.dropdown}>
          <div className={styles.dropdownHeader}>
            <span>Job Queue</span>
            {finishedJobs.length > 0 && (
              <button
                className={styles.clearBtn}
                onClick={() => {
                  clearFinishedJobs()
                  if (activeJobs.length === 0) setIsOpen(false)
                }}
              >
                Clear finished
              </button>
            )}
          </div>

          <div className={styles.jobList}>
            {activeJobs.map((job) => (
              <JobItem
                key={job.id}
                job={job}
                onRemove={() => removeJob(job.id)}
                onCancel={() => cancelJob(job.id)}
              />
            ))}

            {finishedJobs.length > 0 && activeJobs.length > 0 && (
              <div className={styles.divider} />
            )}

            {finishedJobs.map((job) => (
              <JobItem
                key={job.id}
                job={job}
                onRemove={() => removeJob(job.id)}
                onCancel={() => cancelJob(job.id)}
              />
            ))}
          </div>

          {jobs.length === 0 && (
            <div className={styles.empty}>No jobs in queue</div>
          )}
        </div>
      )}
    </div>
  )
}
