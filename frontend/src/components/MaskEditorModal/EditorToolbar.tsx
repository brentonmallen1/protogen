import type { EditorTool } from '../../stores/maskEditorStore'
import styles from './MaskEditorModal.module.css'

interface Props {
  tool: EditorTool
  brushSize: number
  isCropping: boolean
  processing: boolean
  zoom: number
  onToolChange: (tool: EditorTool) => void
  onBrushSizeChange: (size: number) => void
  onCropToggle: () => void
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
  onRemoveBackground: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
}

export default function EditorToolbar({
  tool,
  brushSize,
  isCropping,
  processing,
  zoom,
  onToolChange,
  onBrushSizeChange,
  onCropToggle,
  onUndo,
  onRedo,
  onClear,
  onRemoveBackground,
  onZoomIn,
  onZoomOut,
  onZoomReset,
}: Props) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.toolGroup}>
        <button
          className={`${styles.toolBtn} ${tool === 'brush' && !isCropping ? styles.active : ''}`}
          onClick={() => onToolChange('brush')}
          aria-pressed={tool === 'brush' && !isCropping}
          aria-label="Brush tool"
          title="Brush (B)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 19l7-7 3 3-7 7-3-3z" />
            <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
            <path d="M2 2l7.586 7.586" />
            <circle cx="11" cy="11" r="2" />
          </svg>
        </button>
        <button
          className={`${styles.toolBtn} ${tool === 'eraser' && !isCropping ? styles.active : ''}`}
          onClick={() => onToolChange('eraser')}
          aria-pressed={tool === 'eraser' && !isCropping}
          aria-label="Eraser tool"
          title="Eraser (E)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20 20H7L3 16a1 1 0 010-1.4l10-10a1 1 0 011.4 0l7 7a1 1 0 010 1.4L16 18" />
            <path d="M6.5 13.5L11 9" />
          </svg>
        </button>
        <button
          className={`${styles.toolBtn} ${isCropping ? styles.active : ''}`}
          onClick={onCropToggle}
          aria-pressed={isCropping}
          aria-label="Crop tool"
          title="Crop mask area"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 2v4H2M18 22v-4h4M2 6h20M22 18H2M6 2l12 20" />
          </svg>
        </button>
      </div>

      <div className={styles.brushSizeGroup}>
        <label htmlFor="brush-size" className={styles.brushSizeLabel}>
          Size
        </label>
        <input
          id="brush-size"
          type="range"
          min="5"
          max="100"
          value={brushSize}
          onChange={(e) => onBrushSizeChange(parseInt(e.target.value))}
          className={styles.brushSlider}
        />
        <span className={styles.brushSizeValue}>{brushSize}px</span>
      </div>

      <div className={styles.toolGroup}>
        <button
          className={styles.toolBtn}
          onClick={onUndo}
          aria-label="Undo"
          title="Undo (⌘Z)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 00-9-9 9 9 0 00-6 2.3L3 13" />
          </svg>
        </button>
        <button
          className={styles.toolBtn}
          onClick={onRedo}
          aria-label="Redo"
          title="Redo (⌘⇧Z)"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 7v6h-6" />
            <path d="M3 17a9 9 0 019-9 9 9 0 016 2.3l3 2.7" />
          </svg>
        </button>
        <button
          className={styles.toolBtn}
          onClick={onClear}
          aria-label="Clear mask"
          title="Clear all"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
          </svg>
        </button>
      </div>

      <div className={styles.toolGroup}>
        <button
          className={styles.toolBtn}
          onClick={onZoomOut}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35M8 11h6" />
          </svg>
        </button>
        <button
          className={styles.toolBtn}
          onClick={onZoomReset}
          aria-label="Reset zoom"
          title="Reset zoom (100%)"
        >
          <span className={styles.zoomLabel}>{Math.round(zoom * 100)}%</span>
        </button>
        <button
          className={styles.toolBtn}
          onClick={onZoomIn}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
          </svg>
        </button>
      </div>

      <div className={styles.autoGroup}>
        <button
          className={styles.autoBtn}
          onClick={onRemoveBackground}
          disabled={processing}
          title="Auto-remove background using AI"
        >
          {processing ? (
            <>
              <svg className={styles.spinner} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 11-6.219-8.56" />
              </svg>
              Processing...
            </>
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" />
                <circle cx="12" cy="12" r="4" />
              </svg>
              Auto Remove BG
            </>
          )}
        </button>
      </div>
    </div>
  )
}
