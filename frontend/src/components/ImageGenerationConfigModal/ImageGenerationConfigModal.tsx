import { useState, useEffect, useRef } from 'react'
import { imagesApi, ImageModel } from '../../api/client'
import styles from './ImageGenerationConfigModal.module.css'

export interface ImageGenerationConfig {
  model: string
  num_inference_steps: number | null
  guidance_scale: number
  seed: number | null
}

interface ImageGenerationConfigModalProps {
  isOpen: boolean
  onClose: () => void
  onApply: (config: ImageGenerationConfig) => void
  initialConfig?: ImageGenerationConfig
  defaultModel?: string
}

const DEFAULT_CONFIG: ImageGenerationConfig = {
  model: 'flux-schnell',
  num_inference_steps: null,
  guidance_scale: 7.5,
  seed: null,
}

export default function ImageGenerationConfigModal({
  isOpen,
  onClose,
  onApply,
  initialConfig,
  defaultModel = 'flux-schnell',
}: ImageGenerationConfigModalProps) {
  const [config, setConfig] = useState<ImageGenerationConfig>(initialConfig ?? { ...DEFAULT_CONFIG, model: defaultModel })
  const [useSeed, setUseSeed] = useState(initialConfig?.seed != null)
  const [useCustomSteps, setUseCustomSteps] = useState(initialConfig?.num_inference_steps != null)
  const [models, setModels] = useState<ImageModel[]>([])
  const [loadingModels, setLoadingModels] = useState(false)
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen) {
      setConfig(initialConfig ?? { ...DEFAULT_CONFIG, model: defaultModel })
      setUseSeed(initialConfig?.seed != null)
      setUseCustomSteps(initialConfig?.num_inference_steps != null)

      if (models.length === 0) {
        setLoadingModels(true)
        imagesApi.listModels()
          .then((res) => setModels(res.data))
          .catch(() => {})
          .finally(() => setLoadingModels(false))
      }
    }
  }, [isOpen, initialConfig, defaultModel, models.length])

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
    const selectedModel = models.find((m) => m.id === config.model)
    onApply({
      ...config,
      num_inference_steps: useCustomSteps ? (config.num_inference_steps ?? selectedModel?.default_steps ?? 50) : null,
      seed: useSeed ? config.seed : null,
    })
  }

  const selectedModel = models.find((m) => m.id === config.model)
  const displaySteps = config.num_inference_steps ?? selectedModel?.default_steps ?? 50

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
          <h2 id="modal-title">Image Generation Settings</h2>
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

        <div className={styles.infoBox}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
          <span>Output: 512×512 (optimized for mesh generation)</span>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="model">
              Model
              <span className={styles.hint}>Choose the image generation model</span>
            </label>
            <select
              id="model"
              className={styles.select}
              value={config.model}
              onChange={(e) => {
                const newModel = e.target.value
                const newModelInfo = models.find((m) => m.id === newModel)
                setConfig((c) => ({
                  ...c,
                  model: newModel,
                  num_inference_steps: useCustomSteps ? c.num_inference_steps : null,
                }))
                if (!useCustomSteps && newModelInfo) {
                  setConfig((c) => ({ ...c, num_inference_steps: null }))
                }
              }}
              disabled={loadingModels}
            >
              {loadingModels ? (
                <option>Loading models...</option>
              ) : (
                models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.default_steps} steps)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={useCustomSteps}
                onChange={(e) => {
                  setUseCustomSteps(e.target.checked)
                  if (!e.target.checked) {
                    setConfig((c) => ({ ...c, num_inference_steps: null }))
                  } else {
                    setConfig((c) => ({ ...c, num_inference_steps: selectedModel?.default_steps ?? 50 }))
                  }
                }}
              />
              <span>Custom inference steps</span>
              <span className={styles.hint}>Default: {selectedModel?.default_steps ?? 50}</span>
            </label>
            {useCustomSteps && (
              <div className={styles.inputRow}>
                <input
                  type="range"
                  id="steps"
                  min={1}
                  max={100}
                  step={1}
                  value={displaySteps}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, num_inference_steps: parseInt(e.target.value) }))
                  }
                />
                <span className={styles.value}>{displaySteps}</span>
              </div>
            )}
          </div>

          <div className={styles.field}>
            <label htmlFor="guidance">
              Guidance Scale
              <span className={styles.hint}>How closely to follow the prompt</span>
            </label>
            <div className={styles.inputRow}>
              <input
                type="range"
                id="guidance"
                min={1}
                max={20}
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
            <button type="submit" className={styles.applyBtn}>
              Apply Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
