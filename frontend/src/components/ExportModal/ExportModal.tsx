import { useState, useEffect, useRef } from 'react'
import { meshesApi, ExportFormat, ExportUnit, ExportPreview } from '../../api/client'
import styles from './ExportModal.module.css'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
  meshId: number
}

const FORMAT_LABELS: Record<ExportFormat, { name: string; desc: string }> = {
  stl: { name: 'STL', desc: 'Most compatible, 3D printing standard' },
  obj: { name: 'OBJ', desc: 'Widely supported, includes normals' },
  glb: { name: 'GLB', desc: 'Compact binary, web-ready' },
  '3mf': { name: '3MF', desc: 'Modern print format, recommended' },
}

const UNIT_LABELS: Record<ExportUnit, string> = {
  mm: 'Millimeters (mm)',
  inch: 'Inches (in)',
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${bytes} B`
}

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
  return n.toLocaleString()
}

export default function ExportModal({ isOpen, onClose, meshId }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('stl')
  const [unit, setUnit] = useState<ExportUnit>('mm')
  const [scale, setScale] = useState(1.0)
  const [preview, setPreview] = useState<ExportPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen && meshId) {
      setLoading(true)
      setError(null)
      meshesApi
        .getExportPreview(meshId)
        .then((res) => {
          setPreview(res.data)
        })
        .catch((err) => {
          setError(err.response?.data?.detail || 'Failed to load preview')
        })
        .finally(() => {
          setLoading(false)
        })
    }
  }, [isOpen, meshId])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const handleExport = async () => {
    setExporting(true)
    setError(null)

    try {
      const response = await meshesApi.exportMesh(meshId, { format, unit, scale })
      const blob = new Blob([response.data])
      const extension = format === '3mf' ? '3mf' : format
      const filename = preview ? `${preview.filename}.${extension}` : `mesh.${extension}`

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      onClose()
    } catch (err: unknown) {
      const axiosError = err as { response?: { data?: { detail?: string } } }
      setError(axiosError.response?.data?.detail || 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  if (!isOpen) return null

  const estimatedSize = preview?.estimated_sizes[format] ?? 0
  const scaledBounds = preview?.stats.bounds_mm
    ? {
        x: preview.stats.bounds_mm.x * scale,
        y: preview.stats.bounds_mm.y * scale,
        z: preview.stats.bounds_mm.z * scale,
      }
    : null

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
      >
        <div className={styles.header}>
          <h2 id="export-modal-title">Export Mesh</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {loading ? (
          <div className={styles.loadingState}>
            <div className={styles.spinner} />
            <span>Loading mesh info...</span>
          </div>
        ) : error && !preview ? (
          <div className={styles.errorState}>
            <span>{error}</span>
          </div>
        ) : (
          <>
            {preview && (
              <div className={styles.statsSection}>
                <div className={styles.statRow}>
                  <span className={styles.statLabel}>Filename</span>
                  <span className={styles.statValue}>{preview.filename}</span>
                </div>
                <div className={styles.statRow}>
                  <span className={styles.statLabel}>Geometry</span>
                  <span className={styles.statValue}>
                    {formatNumber(preview.stats.faces)} faces, {formatNumber(preview.stats.vertices)} vertices
                  </span>
                </div>
                {scaledBounds && (
                  <div className={styles.statRow}>
                    <span className={styles.statLabel}>Dimensions</span>
                    <span className={styles.statValue}>
                      {scaledBounds.x.toFixed(1)} × {scaledBounds.y.toFixed(1)} × {scaledBounds.z.toFixed(1)}{' '}
                      {unit === 'mm' ? 'mm' : 'in'}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className={styles.form}>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Format</label>
                <div className={styles.formatGrid}>
                  {(Object.keys(FORMAT_LABELS) as ExportFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className={`${styles.formatOption} ${format === fmt ? styles.selected : ''}`}
                      onClick={() => setFormat(fmt)}
                    >
                      <span className={styles.formatName}>{FORMAT_LABELS[fmt].name}</span>
                      <span className={styles.formatDesc}>{FORMAT_LABELS[fmt].desc}</span>
                      {preview && (
                        <span className={styles.formatSize}>
                          ~{formatFileSize(preview.estimated_sizes[fmt])}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.fieldRow}>
                <div className={styles.field}>
                  <label htmlFor="unit" className={styles.fieldLabel}>
                    Units
                  </label>
                  <select
                    id="unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as ExportUnit)}
                    className={styles.select}
                  >
                    {(Object.keys(UNIT_LABELS) as ExportUnit[]).map((u) => (
                      <option key={u} value={u}>
                        {UNIT_LABELS[u]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="scale" className={styles.fieldLabel}>
                    Scale
                  </label>
                  <div className={styles.scaleInput}>
                    <input
                      id="scale"
                      type="number"
                      min={0.01}
                      max={100}
                      step={0.1}
                      value={scale}
                      onChange={(e) => setScale(parseFloat(e.target.value) || 1)}
                      className={styles.numberInput}
                    />
                    <span className={styles.scaleX}>×</span>
                  </div>
                </div>
              </div>

              {error && (
                <div className={styles.errorBanner}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 8v4M12 16h.01" />
                  </svg>
                  {error}
                </div>
              )}

              <div className={styles.actions}>
                <button type="button" onClick={onClose} className={styles.cancelBtn} disabled={exporting}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className={styles.exportBtn}
                  disabled={exporting || loading}
                >
                  {exporting ? (
                    <>
                      <div className={styles.spinnerSmall} />
                      Exporting...
                    </>
                  ) : (
                    <>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                        <polyline points="7,10 12,15 17,10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      Download {FORMAT_LABELS[format].name}
                      {estimatedSize > 0 && <span className={styles.sizeHint}>({formatFileSize(estimatedSize)})</span>}
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
