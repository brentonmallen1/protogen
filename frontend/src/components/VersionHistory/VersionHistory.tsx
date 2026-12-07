import { MeshVersion } from '../../api/client'
import styles from './VersionHistory.module.css'

interface VersionHistoryProps {
  meshId: number
  versions: MeshVersion[]
  currentVersion: number
  maxVersion: number
  onUndo: () => void
  onRedo: () => void
  onPreviewVersion?: (version: number) => void
  disabled?: boolean
  newlyCreatedVersion?: number
}

function UndoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 7v6h6" />
      <path d="M3 13a9 9 0 1 0 3-7.7L3 7" />
    </svg>
  )
}

function RedoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 7v6h-6" />
      <path d="M21 13a9 9 0 1 1-3-7.7L21 7" />
    </svg>
  )
}

function formatOperation(operation: string): string {
  if (operation === 'generate') return 'Generated'
  if (operation.startsWith('repair:')) {
    const ops = operation.replace('repair:', '').split(',')
    if (ops.length === 1) {
      return ops[0].replace(/_/g, ' ')
    }
    return `${ops.length} repairs`
  }
  return operation
}

export default function VersionHistory({
  versions,
  currentVersion,
  maxVersion,
  onUndo,
  onRedo,
  onPreviewVersion,
  disabled = false,
  newlyCreatedVersion,
}: VersionHistoryProps) {
  const canUndo = currentVersion > 1 && !disabled
  const canRedo = currentVersion < maxVersion && !disabled

  const sortedVersions = [...versions].sort((a, b) => b.version - a.version)

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.label}>Version History</span>
        <div className={styles.controls}>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className={styles.controlBtn}
            title="Undo (previous version)"
          >
            <UndoIcon />
          </button>
          <span className={styles.versionBadge}>v{currentVersion}</span>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className={styles.controlBtn}
            title="Redo (next version)"
          >
            <RedoIcon />
          </button>
        </div>
      </div>

      {sortedVersions.length > 1 && (
        <div className={styles.timeline}>
          {sortedVersions.map((version, index) => (
            <div
              key={version.id}
              className={`${styles.versionDot} ${version.version === currentVersion ? styles.active : ''} ${version.version > currentVersion ? styles.future : ''} ${version.version === newlyCreatedVersion ? styles.new : ''}`}
              onClick={() => onPreviewVersion?.(version.version)}
              title={`v${version.version}: ${formatOperation(version.operation)}`}
            >
              <div className={styles.dot} />
              {index < sortedVersions.length - 1 && <div className={styles.connector} />}
              <div className={styles.versionInfo}>
                <span className={styles.versionLabel}>v{version.version}</span>
                <span className={styles.operationLabel}>{formatOperation(version.operation)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
