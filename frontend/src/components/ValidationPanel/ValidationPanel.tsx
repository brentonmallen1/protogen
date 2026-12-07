import { ValidationResult, ValidationCheck } from '../../api/client'
import styles from './ValidationPanel.module.css'

interface ValidationPanelProps {
  meshId: number
  validationResult: ValidationResult | null
  onValidate: () => void
  isValidating: boolean
  progress?: number
  stage?: string | null
  justUpdated?: boolean
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="12" cy="12" r="10" />
      <path d="M15 9l-6 6M9 9l6 6" />
    </svg>
  )
}

function CheckItem({ check }: { check: ValidationCheck }) {
  return (
    <div className={`${styles.checkItem} ${styles[check.status]}`}>
      <div className={styles.checkIcon}>
        {check.status === 'pass' && <CheckIcon />}
        {check.status === 'warn' && <AlertIcon />}
        {check.status === 'fail' && <XIcon />}
      </div>
      <div className={styles.checkInfo}>
        <span className={styles.checkLabel}>{check.label}</span>
        <span className={styles.checkMessage}>{check.message}</span>
      </div>
    </div>
  )
}

function formatNumber(n: number): string {
  return n.toLocaleString()
}

export default function ValidationPanel({
  validationResult,
  onValidate,
  isValidating,
  progress = 0,
  stage,
  justUpdated = false,
}: ValidationPanelProps) {
  const stats = validationResult?.stats

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <h3 className={styles.title}>
          Manufacturing Check
          {justUpdated && <span className={styles.updatedBadge}>Updated</span>}
        </h3>
        {!validationResult && !isValidating && (
          <button onClick={onValidate} className={styles.validateBtn}>
            Run Check
          </button>
        )}
      </div>

      {isValidating && (
        <div className={styles.progress}>
          <div className={styles.progressHeader}>
            <span className={styles.progressStage}>{stage || 'Starting...'}</span>
            <span className={styles.progressPercent}>{progress}%</span>
          </div>
          <div className={styles.progressBar}>
            <div
              className={styles.progressFill}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {validationResult && (
        <>
          <div className={`${styles.summary} ${validationResult.passed ? styles.passed : styles.failed}`}>
            <div className={styles.summaryIcon}>
              {validationResult.passed ? <CheckIcon /> : <AlertIcon />}
            </div>
            <div className={styles.summaryText}>
              <span className={styles.summaryTitle}>
                {validationResult.passed ? 'Ready for Printing' : 'Issues Found'}
              </span>
              <span className={styles.summarySubtitle}>
                {validationResult.summary}
              </span>
            </div>
          </div>

          <div className={styles.checks}>
            {Object.entries(validationResult.checks).map(([key, check]) => (
              <CheckItem key={key} check={check} />
            ))}
          </div>

          {stats && (
            <div className={styles.stats}>
              <div className={styles.statItem}>
                <span className={styles.statLabel}>Vertices</span>
                <span className={styles.statValue}>{formatNumber(stats.vertices)}</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statLabel}>Faces</span>
                <span className={styles.statValue}>{formatNumber(stats.faces)}</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statLabel}>Volume</span>
                <span className={styles.statValue}>{stats.volume_mm3.toFixed(1)} mm³</span>
              </div>
              <div className={styles.statItem}>
                <span className={styles.statLabel}>Bounding Box</span>
                <span className={styles.statValue}>
                  {stats.bounding_box.x.toFixed(1)} × {stats.bounding_box.y.toFixed(1)} × {stats.bounding_box.z.toFixed(1)} mm
                </span>
              </div>
            </div>
          )}

          <button onClick={onValidate} className={styles.revalidateBtn} disabled={isValidating}>
            Re-run Check
          </button>
        </>
      )}

      {!validationResult && !isValidating && (
        <p className={styles.hint}>
          Check if this mesh is ready for 3D printing
        </p>
      )}
    </div>
  )
}
