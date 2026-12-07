import styles from './JobProgress.module.css'

interface JobDetails {
  step?: number
  total_steps?: number
}

interface JobProgressProps {
  progress: number
  stage: string | null
  status: 'pending' | 'running' | 'completed' | 'failed'
  details?: JobDetails
}

export default function JobProgress({ progress, stage, status, details }: JobProgressProps) {
  const getStatusColor = () => {
    switch (status) {
      case 'completed':
        return 'var(--color-success)'
      case 'failed':
        return 'var(--color-error)'
      case 'running':
        return 'var(--color-primary)'
      default:
        return 'var(--color-text-muted)'
    }
  }

  const hasStepInfo = details?.step !== undefined && details?.total_steps !== undefined
  const stepProgress = hasStepInfo ? (details.step! / details.total_steps!) * 100 : 0

  return (
    <div className={styles.container} role="status" aria-live="polite">
      <div className={styles.header}>
        <span className={styles.stage}>{stage || 'Waiting...'}</span>
        <span className={styles.percent}>{progress}%</span>
      </div>

      <div className={styles.progressBar}>
        <div
          className={`${styles.progressFill} ${status === 'running' ? styles.animated : ''}`}
          style={{
            width: `${progress}%`,
            backgroundColor: getStatusColor(),
          }}
        />
      </div>

      {hasStepInfo && status === 'running' && (
        <div className={styles.stepInfo}>
          <div className={styles.stepHeader}>
            <span className={styles.stepLabel}>Step {details.step} of {details.total_steps}</span>
            <span className={styles.stepPercent}>{Math.round(stepProgress)}%</span>
          </div>
          <div className={styles.stepBar}>
            <div
              className={styles.stepFill}
              style={{ width: `${stepProgress}%` }}
            />
          </div>
        </div>
      )}

      {status === 'failed' && (
        <span className={styles.errorText}>Generation failed</span>
      )}

      {status === 'completed' && (
        <span className={styles.successText}>Complete!</span>
      )}
    </div>
  )
}
