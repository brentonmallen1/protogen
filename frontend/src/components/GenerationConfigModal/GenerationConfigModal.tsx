import { useState, useEffect, useRef, useCallback } from 'react'
import { GenerationConfig, imagesApi, Image, ImageViewAssignment, ViewType } from '../../api/client'
import { useAuthStore } from '../../stores/authStore'
import styles from './GenerationConfigModal.module.css'

interface GenerationConfigModalProps {
  isOpen: boolean
  onClose: () => void
  onGenerate: (config: GenerationConfig, viewAssignments?: ImageViewAssignment[]) => void
  selectedImages: Image[]
}

const DEFAULT_CONFIG: GenerationConfig = {
  num_inference_steps: 50,
  guidance_scale: 7.5,
  octree_resolution: 384,
  seed: null,
  border_ratio: 0.15,
}

const VIEW_OPTIONS: { value: ViewType; label: string }[] = [
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Back' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

export default function GenerationConfigModal({
  isOpen,
  onClose,
  onGenerate,
  selectedImages,
}: GenerationConfigModalProps) {
  const [config, setConfig] = useState<GenerationConfig>(DEFAULT_CONFIG)
  const [useSeed, setUseSeed] = useState(false)
  const [showPreprocessing, setShowPreprocessing] = useState(false)
  const [maskedUrls, setMaskedUrls] = useState<Record<number, string>>({})
  const [preprocessedUrls, setPreprocessedUrls] = useState<Record<number, string>>({})
  const [viewAssignments, setViewAssignments] = useState<Record<number, ViewType>>({})
  const modalRef = useRef<HTMLDivElement>(null)
  const maskedBlobUrlsRef = useRef<string[]>([])
  const preprocessedBlobUrlsRef = useRef<string[]>([])
  const token = useAuthStore((s) => s.token)

  const isMultiView = selectedImages.length > 1
  const selectedImageIds = selectedImages.map((img) => img.id)

  useEffect(() => {
    if (isOpen) {
      setConfig(DEFAULT_CONFIG)
      setUseSeed(false)
      setShowPreprocessing(false)
      const defaultViews: Record<number, ViewType> = {}
      selectedImages.forEach((img, i) => {
        defaultViews[img.id] = VIEW_OPTIONS[i % VIEW_OPTIONS.length].value
      })
      setViewAssignments(defaultViews)
    }
  }, [isOpen, selectedImages])

  useEffect(() => {
    if (!isOpen || selectedImageIds.length === 0) return

    maskedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    maskedBlobUrlsRef.current = []
    setMaskedUrls({})

    selectedImageIds.forEach(async (id) => {
      try {
        const response = await fetch(imagesApi.getMaskedUrl(id), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        if (response.ok) {
          const blob = await response.blob()
          const url = URL.createObjectURL(blob)
          maskedBlobUrlsRef.current.push(url)
          setMaskedUrls((prev) => ({ ...prev, [id]: url }))
        }
      } catch (err) {
        console.error(`Failed to load masked preview for image ${id}:`, err)
      }
    })

    return () => {
      maskedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      maskedBlobUrlsRef.current = []
    }
  }, [isOpen, token, selectedImageIds.join(',')])

  const fetchPreprocessedPreviews = useCallback(async () => {
    if (!isOpen || selectedImageIds.length === 0) return

    preprocessedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    preprocessedBlobUrlsRef.current = []
    setPreprocessedUrls({})

    for (const id of selectedImageIds) {
      try {
        const response = await imagesApi.getPreprocessPreview(id, {
          border_ratio: config.border_ratio ?? 0.15,
        })
        const url = URL.createObjectURL(response.data)
        preprocessedBlobUrlsRef.current.push(url)
        setPreprocessedUrls((prev) => ({ ...prev, [id]: url }))
      } catch (err) {
        console.error(`Failed to load preprocessed preview for image ${id}:`, err)
      }
    }
  }, [isOpen, selectedImageIds, config.border_ratio])

  useEffect(() => {
    if (!isOpen || selectedImageIds.length === 0) return

    const timeout = setTimeout(fetchPreprocessedPreviews, 300)
    return () => clearTimeout(timeout)
  }, [isOpen, selectedImageIds.join(','), config.border_ratio, fetchPreprocessedPreviews])

  useEffect(() => {
    return () => {
      preprocessedBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      preprocessedBlobUrlsRef.current = []
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const finalConfig = {
      ...config,
      seed: useSeed ? config.seed : null,
    }

    if (isMultiView) {
      const assignments: ImageViewAssignment[] = selectedImages.map((img) => ({
        image_id: img.id,
        view: viewAssignments[img.id],
      }))
      onGenerate(finalConfig, assignments)
    } else {
      onGenerate(finalConfig)
    }
  }

  if (!isOpen) return null

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className={styles.header}>
          <h2 id="modal-title">Generation Settings</h2>
          <button
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className={styles.previewSection}>
          <div className={styles.previewColumns}>
            <div className={styles.previewColumn}>
              <div className={styles.previewLabel}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15l-5-5L5 21" />
                </svg>
                {isMultiView ? 'Multi-View Input' : 'Masked Input'}
              </div>
              <div className={styles.previewGrid}>
                {selectedImages.map((image) => (
                  <div key={image.id} className={styles.previewCard}>
                    {maskedUrls[image.id] ? (
                      <img
                        src={maskedUrls[image.id]}
                        alt="Masked preview"
                        className={styles.previewImage}
                      />
                    ) : (
                      <div className={styles.previewLoading}>
                        <div className={styles.spinner} />
                      </div>
                    )}
                    {isMultiView && (
                      <select
                        className={styles.viewSelect}
                        value={viewAssignments[image.id] || 'front'}
                        onChange={(e) =>
                          setViewAssignments((prev) => ({
                            ...prev,
                            [image.id]: e.target.value as ViewType,
                          }))
                        }
                      >
                        {VIEW_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.previewArrow}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </div>
            <div className={styles.previewColumn}>
              <div className={styles.previewLabel}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="2" y="2" width="20" height="20" rx="2" />
                  <path d="M7 7h10v10H7z" />
                </svg>
                Model Input (512×512)
              </div>
              <div className={styles.previewGrid}>
                {selectedImages.map((image) => (
                  <div key={image.id} className={styles.previewCard}>
                    {preprocessedUrls[image.id] ? (
                      <img
                        src={preprocessedUrls[image.id]}
                        alt="Preprocessed preview"
                        className={styles.previewImage}
                      />
                    ) : (
                      <div className={styles.previewLoading}>
                        <div className={styles.spinner} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
          {isMultiView && (
            <div className={styles.guidancePanel}>
              <div className={styles.guidanceIcon}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4M12 8h.01" />
                </svg>
              </div>
              <div className={styles.guidanceContent}>
                <strong>Multi-View Tips</strong>
                <ul>
                  <li>Use images from different angles (ideally 90° apart)</li>
                  <li>Keep lighting consistent across all photos</li>
                  <li>Center the subject at similar scale in each image</li>
                </ul>
              </div>
            </div>
          )}
          <button
            type="button"
            className={styles.preprocessToggle}
            onClick={() => setShowPreprocessing(!showPreprocessing)}
            aria-expanded={showPreprocessing}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={showPreprocessing ? styles.rotated : ''}
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
            Preprocessing Options
          </button>
          {showPreprocessing && (
            <div className={styles.preprocessControls}>
              <div className={styles.preprocessField}>
                <label htmlFor="borderRatio">
                  Border Padding
                  <span className={styles.hint}>Space around object (affects centering)</span>
                </label>
                <div className={styles.inputRow}>
                  <input
                    type="range"
                    id="borderRatio"
                    min={0.05}
                    max={0.30}
                    step={0.01}
                    value={config.border_ratio ?? 0.15}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, border_ratio: parseFloat(e.target.value) }))
                    }
                  />
                  <span className={styles.value}>{Math.round((config.border_ratio ?? 0.15) * 100)}%</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="steps">
              Inference Steps
              <span className={styles.hint}>More steps = better quality, slower</span>
            </label>
            <div className={styles.inputRow}>
              <input
                type="range"
                id="steps"
                min={10}
                max={100}
                step={5}
                value={config.num_inference_steps}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, num_inference_steps: parseInt(e.target.value) }))
                }
              />
              <span className={styles.value}>{config.num_inference_steps}</span>
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="guidance">
              Guidance Scale
              <span className={styles.hint}>How closely to follow the input image</span>
            </label>
            <div className={styles.inputRow}>
              <input
                type="range"
                id="guidance"
                min={1}
                max={15}
                step={0.5}
                value={config.guidance_scale}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, guidance_scale: parseFloat(e.target.value) }))
                }
              />
              <span className={styles.value}>{config.guidance_scale.toFixed(1)}</span>
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="resolution">
              Mesh Resolution
              <span className={styles.hint}>Higher = more detail, larger file</span>
            </label>
            <div className={styles.inputRow}>
              <select
                id="resolution"
                value={config.octree_resolution}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, octree_resolution: parseInt(e.target.value) }))
                }
                className={styles.select}
              >
                <option value={256}>Low (256)</option>
                <option value={384}>Medium (384)</option>
                <option value={512}>High (512)</option>
              </select>
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={useSeed}
                onChange={(e) => setUseSeed(e.target.checked)}
              />
              <span>Use fixed seed</span>
              <span className={styles.hint}>For reproducible results</span>
            </label>
            {useSeed && (
              <input
                type="number"
                value={config.seed ?? 42}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, seed: parseInt(e.target.value) || 42 }))
                }
                className={styles.seedInput}
                placeholder="Seed"
              />
            )}
          </div>

          <div className={styles.actions}>
            <button type="button" onClick={onClose} className={styles.cancelBtn}>
              Cancel
            </button>
            <button type="submit" className={styles.generateBtn}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
              Generate Mesh
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
