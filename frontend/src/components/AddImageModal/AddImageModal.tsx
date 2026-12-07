import { useState, useCallback, useEffect, useRef } from 'react'
import { useDropzone } from 'react-dropzone'
import { ImageGenerationRequest } from '../../api/client'
import { ImageGenerationConfigModal, ImageGenerationConfig } from '../ImageGenerationConfigModal'
import styles from './AddImageModal.module.css'

interface AddImageModalProps {
  isOpen: boolean
  onClose: () => void
  onUpload: (files: File[]) => Promise<void>
  onGenerate: (request: ImageGenerationRequest) => Promise<void>
  appDefaultPrompt?: string
  projectPrompt?: string | null
  defaultModel?: string
  onEditProjectPrompt?: () => void
}

type Tab = 'upload' | 'generate'

const DEFAULT_MODEL = 'flux-schnell'

const getDefaultConfig = (model: string): ImageGenerationConfig => ({
  model,
  num_inference_steps: null,
  guidance_scale: 7.5,
  seed: null,
})

export default function AddImageModal({
  isOpen,
  onClose,
  onUpload,
  onGenerate,
  appDefaultPrompt = '',
  projectPrompt,
  defaultModel = DEFAULT_MODEL,
  onEditProjectPrompt,
}: AddImageModalProps) {
  const [activeTab, setActiveTab] = useState<Tab>('upload')
  const [files, setFiles] = useState<File[]>([])
  const [prompt, setPrompt] = useState('')
  const [negativePrompt, setNegativePrompt] = useState('')
  const [showNegativePrompt, setShowNegativePrompt] = useState(false)
  const [config, setConfig] = useState<ImageGenerationConfig>(() => getDefaultConfig(defaultModel))
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [useSystemPrompt, setUseSystemPrompt] = useState(true)
  const modalRef = useRef<HTMLDivElement>(null)

  const activeSystemPrompt = projectPrompt ?? appDefaultPrompt
  const promptSource = projectPrompt ? 'project' : 'app default'

  useEffect(() => {
    if (isOpen) {
      setActiveTab('upload')
      setFiles([])
      setPrompt('')
      setNegativePrompt('')
      setShowNegativePrompt(false)
      setConfig(getDefaultConfig(defaultModel))
      setError('')
      setUseSystemPrompt(true)
    }
  }, [isOpen, defaultModel])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !showConfigModal) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose, showConfigModal])

  const onDrop = useCallback((acceptedFiles: File[]) => {
    setFiles((prev) => [...prev, ...acceptedFiles])
    setError('')
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp'],
    },
  })

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const handleUpload = async () => {
    if (files.length === 0) {
      setError('Please select at least one image')
      return
    }

    setUploading(true)
    setError('')

    try {
      await onUpload(files)
      onClose()
    } catch {
      setError('Failed to upload images')
    } finally {
      setUploading(false)
    }
  }

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError('Please enter a prompt')
      return
    }

    setGenerating(true)
    setError('')

    try {
      const fullPrompt = useSystemPrompt && activeSystemPrompt
        ? `${prompt.trim()}, ${activeSystemPrompt}`
        : prompt.trim()

      await onGenerate({
        prompt: fullPrompt,
        model: config.model,
        negative_prompt: negativePrompt.trim() || undefined,
        num_inference_steps: config.num_inference_steps ?? undefined,
        guidance_scale: config.guidance_scale,
        seed: config.seed,
      })
      onClose()
    } catch {
      setError('Failed to start image generation')
    } finally {
      setGenerating(false)
    }
  }

  const handleConfigApply = (newConfig: ImageGenerationConfig) => {
    setConfig(newConfig)
    setShowConfigModal(false)
  }

  if (!isOpen) return null

  return (
    <>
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
            <h2 id="modal-title">Add Image</h2>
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

          <div className={styles.tabs} role="tablist">
            <button
              role="tab"
              aria-selected={activeTab === 'upload'}
              className={`${styles.tab} ${activeTab === 'upload' ? styles.tabActive : ''}`}
              onClick={() => setActiveTab('upload')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
              </svg>
              Upload
            </button>
            <button
              role="tab"
              aria-selected={activeTab === 'generate'}
              className={`${styles.tab} ${activeTab === 'generate' ? styles.tabActive : ''}`}
              onClick={() => setActiveTab('generate')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
              Generate
            </button>
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <div className={styles.content}>
            {activeTab === 'upload' ? (
              <div className={styles.uploadTab}>
                <div
                  {...getRootProps()}
                  className={`${styles.dropzone} ${isDragActive ? styles.dropzoneActive : ''}`}
                >
                  <input {...getInputProps()} aria-label="Select images" />
                  <div className={styles.dropzoneContent}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <path d="M21 15l-5-5L5 21" />
                    </svg>
                    {isDragActive ? (
                      <p>Drop images here...</p>
                    ) : (
                      <p>Drag & drop images, or click to select</p>
                    )}
                  </div>
                </div>

                {files.length > 0 && (
                  <div className={styles.fileList} role="list">
                    {files.map((file, index) => (
                      <div key={index} className={styles.fileItem} role="listitem">
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() => removeFile(index)}
                          className={styles.removeBtn}
                          aria-label={`Remove ${file.name}`}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6L6 18M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className={styles.actions}>
                  <button
                    type="button"
                    onClick={onClose}
                    className={styles.cancelBtn}
                    disabled={uploading}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleUpload}
                    className={styles.primaryBtn}
                    disabled={uploading || files.length === 0}
                  >
                    {uploading ? 'Uploading...' : `Upload ${files.length > 0 ? `(${files.length})` : ''}`}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.generateTab}>
                <div className={styles.field}>
                  <label htmlFor="prompt">Prompt</label>
                  <textarea
                    id="prompt"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="A 3D printable figurine of a robot holding a coffee cup..."
                    rows={3}
                    autoFocus
                  />
                </div>

                <button
                  type="button"
                  className={styles.toggleBtn}
                  onClick={() => setShowNegativePrompt(!showNegativePrompt)}
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    style={{ transform: showNegativePrompt ? 'rotate(90deg)' : undefined }}
                  >
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                  Negative prompt
                </button>

                {showNegativePrompt && (
                  <div className={styles.field}>
                    <textarea
                      id="negative-prompt"
                      value={negativePrompt}
                      onChange={(e) => setNegativePrompt(e.target.value)}
                      placeholder="blurry, low quality, deformed..."
                      rows={2}
                    />
                  </div>
                )}

                {activeSystemPrompt && (
                  <div className={styles.systemPromptSection}>
                    <label className={styles.systemPromptToggle}>
                      <input
                        type="checkbox"
                        checked={useSystemPrompt}
                        onChange={(e) => setUseSystemPrompt(e.target.checked)}
                      />
                      <span>Add system prompt</span>
                      <span className={styles.promptSource}>({promptSource})</span>
                    </label>
                    {useSystemPrompt && (
                      <div className={styles.systemPromptPreview}>
                        <span>{activeSystemPrompt}</span>
                        {onEditProjectPrompt && (
                          <button
                            type="button"
                            className={styles.editPromptBtn}
                            onClick={onEditProjectPrompt}
                            title="Edit project prompt"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className={styles.configRow}>
                  <span className={styles.configLabel}>
                    {config.model}
                    {config.num_inference_steps && ` • ${config.num_inference_steps} steps`}
                    {` • guidance ${config.guidance_scale}`}
                    {config.seed != null && ` • seed ${config.seed}`}
                  </span>
                  <button
                    type="button"
                    className={styles.settingsBtn}
                    onClick={() => setShowConfigModal(true)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
                    </svg>
                    Settings
                  </button>
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    onClick={onClose}
                    className={styles.cancelBtn}
                    disabled={generating}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className={styles.primaryBtn}
                    disabled={generating || !prompt.trim()}
                  >
                    {generating ? 'Starting...' : 'Generate'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ImageGenerationConfigModal
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        onApply={handleConfigApply}
        initialConfig={config}
        defaultModel={defaultModel}
      />
    </>
  )
}
