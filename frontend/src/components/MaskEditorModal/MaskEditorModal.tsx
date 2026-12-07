import { useEffect, useRef, useCallback, useState } from 'react'
import { useMaskEditorStore } from '../../stores/maskEditorStore'
import { imagesApi, jobsApi, Job } from '../../api/client'
import MaskCanvas, { MaskCanvasHandle } from './MaskCanvas'
import EditorToolbar from './EditorToolbar'
import styles from './MaskEditorModal.module.css'

interface Props {
  onSaved?: () => void
}

export default function MaskEditorModal({ onSaved }: Props) {
  const {
    isOpen,
    image,
    tool,
    brushSize,
    isDirty,
    isCropping,
    closeEditor,
    setTool,
    setBrushSize,
    setDirty,
    setIsCropping,
  } = useMaskEditorStore()

  const modalRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<MaskCanvasHandle>(null)
  const previousActiveElement = useRef<HTMLElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    if (isOpen) {
      previousActiveElement.current = document.activeElement as HTMLElement
    } else {
      previousActiveElement.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose()
        return
      }
      if (e.key === 'b' || e.key === 'B') {
        setTool('brush')
        return
      }
      if (e.key === 'e' || e.key === 'E') {
        setTool('eraser')
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault()
        canvasRef.current?.undo()
        return
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) {
        e.preventDefault()
        canvasRef.current?.redo()
        return
      }
      if (e.key === '[') {
        setBrushSize(Math.max(5, brushSize - 5))
        return
      }
      if (e.key === ']') {
        setBrushSize(Math.min(100, brushSize + 5))
        return
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
        const first = focusable[0]
        const last = focusable[focusable.length - 1]

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, brushSize, setTool, setBrushSize])

  const handleClose = useCallback(() => {
    if (isDirty && !confirm('Discard unsaved changes?')) {
      return
    }
    closeEditor()
  }, [isDirty, closeEditor])

  const handleSave = useCallback(async () => {
    if (!image || !canvasRef.current) return

    setSaving(true)
    setError(null)

    try {
      const blob = await canvasRef.current.getMaskBlob()
      await imagesApi.saveMask(image.id, blob)
      setDirty(false)
      onSaved?.()
      closeEditor()
    } catch (e) {
      setError('Failed to save mask')
      console.error(e)
    } finally {
      setSaving(false)
    }
  }, [image, setDirty, onSaved, closeEditor])

  const handleRemoveBackground = useCallback(async () => {
    if (!image) return

    setProcessing(true)
    setError(null)

    try {
      const res = await imagesApi.removeBackground(image.id)
      const job = res.data

      const pollJob = async (jobId: number): Promise<Job> => {
        const response = await jobsApi.get(jobId)
        const j = response.data
        if (j.status === 'completed' || j.status === 'failed') {
          return j
        }
        await new Promise((r) => setTimeout(r, 1000))
        return pollJob(jobId)
      }

      const result = await pollJob(job.id)
      if (result.status === 'failed') {
        throw new Error(result.result?.error as string || 'Background removal failed')
      }

      onSaved?.()
      canvasRef.current?.reloadMask()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove background')
      console.error(e)
    } finally {
      setProcessing(false)
    }
  }, [image, onSaved])

  const handleUndo = useCallback(() => canvasRef.current?.undo(), [])
  const handleRedo = useCallback(() => canvasRef.current?.redo(), [])
  const handleClear = useCallback(() => canvasRef.current?.clear(), [])
  const handleZoomIn = useCallback(() => {
    canvasRef.current?.zoomIn()
    setZoom(canvasRef.current?.getZoom() ?? 1)
  }, [])
  const handleZoomOut = useCallback(() => {
    canvasRef.current?.zoomOut()
    setZoom(canvasRef.current?.getZoom() ?? 1)
  }, [])
  const handleZoomReset = useCallback(() => {
    canvasRef.current?.resetZoom()
    setZoom(1)
  }, [])

  if (!isOpen || !image) return null

  return (
    <div
      className={styles.overlay}
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mask-editor-title"
    >
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        ref={modalRef}
      >
        <div className={styles.header}>
          <h2 id="mask-editor-title">Edit Mask</h2>
          <button onClick={handleClose} className={styles.closeBtn} aria-label="Close dialog">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <EditorToolbar
          tool={tool}
          brushSize={brushSize}
          isCropping={isCropping}
          processing={processing}
          zoom={zoom}
          onToolChange={setTool}
          onBrushSizeChange={setBrushSize}
          onCropToggle={() => setIsCropping(!isCropping)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onClear={handleClear}
          onRemoveBackground={handleRemoveBackground}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onZoomReset={handleZoomReset}
        />

        {error && (
          <p className={styles.error} role="alert">{error}</p>
        )}

        <div className={styles.canvasContainer}>
          <MaskCanvas
            ref={canvasRef}
            image={image}
            tool={tool}
            brushSize={brushSize}
            isCropping={isCropping}
            onDirtyChange={setDirty}
            onCropComplete={() => setIsCropping(false)}
          />
        </div>

        <div className={styles.footer}>
          <div className={styles.hints}>
            <span>B: Brush</span>
            <span>E: Eraser</span>
            <span>[ / ]: Size</span>
            <span>Scroll: Zoom</span>
            <span>Alt+Drag: Pan</span>
          </div>
          <div className={styles.actions}>
            <button onClick={handleClose} className={styles.cancelBtn} disabled={saving}>
              Cancel
            </button>
            <button
              onClick={handleSave}
              className={styles.saveBtn}
              disabled={saving || !isDirty}
            >
              {saving ? 'Saving...' : 'Save Mask'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
