import { Unit } from './MeshViewerCanvas'
import styles from './MeshViewer.module.css'

interface ViewerControlsProps {
  wireframe: boolean
  showNormals: boolean
  showBoundingBox: boolean
  showAxes: boolean
  unit: Unit
  onWireframeChange: (value: boolean) => void
  onNormalsChange: (value: boolean) => void
  onBoundingBoxChange: (value: boolean) => void
  onAxesChange: (value: boolean) => void
  onUnitChange: (unit: Unit) => void
  onResetCamera: () => void
  onFullscreen: () => void
  onExport?: () => void
}

export default function ViewerControls({
  wireframe,
  showNormals,
  showBoundingBox,
  showAxes,
  unit,
  onWireframeChange,
  onNormalsChange,
  onBoundingBoxChange,
  onAxesChange,
  onUnitChange,
  onResetCamera,
  onFullscreen,
  onExport,
}: ViewerControlsProps) {
  return (
    <div className={styles.controls}>
      <button
        className={`${styles.controlBtn} ${wireframe ? styles.active : ''}`}
        onClick={() => onWireframeChange(!wireframe)}
        title="Toggle wireframe view"
        aria-pressed={wireframe}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
        <span>Wire</span>
      </button>

      <button
        className={`${styles.controlBtn} ${showNormals ? styles.active : ''}`}
        onClick={() => onNormalsChange(!showNormals)}
        title="Toggle normals visualization"
        aria-pressed={showNormals}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>Normals</span>
      </button>

      <button
        className={`${styles.controlBtn} ${showBoundingBox ? styles.active : ''}`}
        onClick={() => onBoundingBoxChange(!showBoundingBox)}
        title="Toggle bounding box with dimensions"
        aria-pressed={showBoundingBox}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" />
        </svg>
        <span>Bounds</span>
      </button>

      <button
        className={`${styles.controlBtn} ${showAxes ? styles.active : ''}`}
        onClick={() => onAxesChange(!showAxes)}
        title="Toggle axes indicator"
        aria-pressed={showAxes}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 3v18M3 12h18" />
          <path d="M19 9l3 3-3 3M9 5l3-3 3 3" />
        </svg>
        <span>Axes</span>
      </button>

      <button
        className={styles.controlBtn}
        onClick={() => onUnitChange(unit === 'mm' ? 'in' : 'mm')}
        title="Toggle unit (mm/inches)"
      >
        <span className={styles.unitToggle}>{unit === 'mm' ? 'mm' : 'in'}</span>
      </button>

      <div className={styles.separator} />

      <button
        className={styles.controlBtn}
        onClick={onResetCamera}
        title="Reset camera to default view"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </svg>
        <span>Reset</span>
      </button>

      {onExport && (
        <button
          className={styles.controlBtn}
          onClick={onExport}
          title="Export mesh"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
            <polyline points="7,10 12,15 17,10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Export</span>
        </button>
      )}

      <button
        className={styles.controlBtn}
        onClick={onFullscreen}
        title="Open fullscreen viewer"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M8 3H5a2 2 0 00-2 2v3M21 8V5a2 2 0 00-2-2h-3M3 16v3a2 2 0 002 2h3M16 21h3a2 2 0 002-2v-3" />
        </svg>
        <span>Expand</span>
      </button>
    </div>
  )
}
