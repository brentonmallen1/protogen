import { useState, useRef, useEffect, useCallback } from 'react'
import * as THREE from 'three'
import { Mesh } from '../../api/client'
import { useMeshBlob } from '../../hooks/useMeshBlob'
import { MeshViewerCanvas, MeshViewerCanvasHandle, MeshStats, Unit } from './MeshViewerCanvas'
import ViewerControls from './ViewerControls'
import ExportModal from '../ExportModal'
import styles from './MeshViewer.module.css'

interface MeshViewerProps {
  meshId: number
  meshes?: Mesh[]
  onMeshChange?: (meshId: number) => void
  className?: string
}

export default function MeshViewer({ meshId, meshes, onMeshChange, className }: MeshViewerProps) {
  const currentMesh = meshes?.find((m) => m.id === meshId)
  const currentVersion = currentMesh?.current_version ?? 1
  const { blobUrl, fileSize, loading, error } = useMeshBlob(meshId, currentVersion)
  const canvasRef = useRef<MeshViewerCanvasHandle>(null)
  const fullscreenCanvasRef = useRef<MeshViewerCanvasHandle>(null)

  const [wireframe, setWireframe] = useState(false)
  const [showNormals, setShowNormals] = useState(false)
  const [showBoundingBox, setShowBoundingBox] = useState(false)
  const [showAxes, setShowAxes] = useState(true)
  const [unit, setUnit] = useState<Unit>('mm')
  const [bounds, setBounds] = useState<THREE.Box3 | null>(null)
  const [stats, setStats] = useState<MeshStats | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)

  const handleResetCamera = () => {
    canvasRef.current?.resetCamera()
  }

  const handleFullscreenResetCamera = () => {
    fullscreenCanvasRef.current?.resetCamera()
  }

  const formatDimension = useCallback((val: number): string => {
    if (unit === 'mm') {
      const mm = val * 1000
      if (mm >= 100) return `${mm.toFixed(0)}`
      if (mm >= 10) return `${mm.toFixed(1)}`
      return `${mm.toFixed(2)}`
    } else {
      const inches = val * 39.3701
      if (inches >= 10) return `${inches.toFixed(1)}`
      return `${inches.toFixed(2)}`
    }
  }, [unit])

  const formatNumber = (n: number): string => {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
    return n.toString()
  }

  const formatFileSize = (bytes: number): string => {
    if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`
    return `${bytes} B`
  }

  const size = bounds ? new THREE.Vector3().copy(bounds.getSize(new THREE.Vector3())) : null
  const unitLabel = unit === 'mm' ? 'mm' : '″'

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isFullscreen])

  const renderViewer = (isModal: boolean) => (
    <>
      <ViewerControls
        wireframe={wireframe}
        showNormals={showNormals}
        showBoundingBox={showBoundingBox}
        showAxes={showAxes}
        unit={unit}
        onWireframeChange={setWireframe}
        onNormalsChange={setShowNormals}
        onBoundingBoxChange={setShowBoundingBox}
        onAxesChange={setShowAxes}
        onUnitChange={setUnit}
        onResetCamera={isModal ? handleFullscreenResetCamera : handleResetCamera}
        onFullscreen={() => setIsFullscreen(!isFullscreen)}
        onExport={() => setShowExportModal(true)}
      />

      <div className={styles.versionBadge} title={`Version ${currentVersion}`}>
        v{currentVersion}
      </div>

      <MeshViewerCanvas
        ref={isModal ? fullscreenCanvasRef : canvasRef}
        blobUrl={blobUrl!}
        wireframe={wireframe}
        showNormals={showNormals}
        showBoundingBox={showBoundingBox}
        showAxes={showAxes}
        unit={unit}
        onBoundsChange={setBounds}
        onStatsChange={setStats}
      />

      {showBoundingBox && size && (
        <div className={styles.dimensionsSummary}>
          <span className={styles.dimX}>X: {formatDimension(size.x)}{unitLabel}</span>
          <span className={styles.dimY}>Y: {formatDimension(size.y)}{unitLabel}</span>
          <span className={styles.dimZ}>Z: {formatDimension(size.z)}{unitLabel}</span>
        </div>
      )}

      {(stats || fileSize) && (
        <div className={styles.meshStats}>
          {stats && (
            <>
              <span title="Triangles">▲ {formatNumber(stats.triangles)}</span>
              <span title="Vertices">• {formatNumber(stats.vertices)}</span>
            </>
          )}
          {fileSize && <span title="File size">📦 {formatFileSize(fileSize)}</span>}
        </div>
      )}
    </>
  )

  return (
    <>
      <div className={`${styles.container} ${className || ''}`}>
        {loading && (
          <div className={styles.loadingOverlay}>
            <div className={styles.spinner} />
            <span>Loading mesh...</span>
          </div>
        )}

        {error && (
          <div className={styles.errorOverlay}>
            <div className={styles.errorIcon}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4M12 16h.01" />
              </svg>
            </div>
            <span>Failed to load mesh</span>
            <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>{error}</span>
          </div>
        )}

        {blobUrl && !loading && !error && renderViewer(false)}
      </div>

      {isFullscreen && blobUrl && (
        <div className={styles.fullscreenOverlay} role="dialog" aria-modal="true" aria-label="Fullscreen mesh viewer">
          <div className={styles.fullscreenContainer}>
            <button
              className={styles.closeFullscreen}
              onClick={() => setIsFullscreen(false)}
              aria-label="Close fullscreen"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
            {renderViewer(true)}
            {meshes && meshes.length > 1 && onMeshChange && (
              <div className={styles.fullscreenVersionSelector}>
                {meshes.map((mesh) => (
                  <button
                    key={mesh.id}
                    className={`${styles.versionBtn} ${mesh.id === meshId ? styles.active : ''}`}
                    onClick={() => onMeshChange(mesh.id)}
                    aria-label={`Switch to version ${mesh.current_version}`}
                  >
                    <span className={styles.versionLabel}>v{mesh.current_version}</span>
                    <span className={styles.versionDate}>
                      {new Date(mesh.created_at).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        meshId={meshId}
      />
    </>
  )
}
