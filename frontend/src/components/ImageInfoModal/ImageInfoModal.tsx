import { useEffect, useRef, useState } from 'react'
import { Image } from '../../api/client'
import styles from './ImageInfoModal.module.css'

interface ImageInfoModalProps {
  isOpen: boolean
  image: Image | null
  onClose: () => void
}

export default function ImageInfoModal({
  isOpen,
  image,
  onClose,
}: ImageInfoModalProps) {
  const [copied, setCopied] = useState(false)
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(false), 2000)
      return () => clearTimeout(timer)
    }
  }, [copied])

  const handleCopyPrompt = async () => {
    if (image?.prompt) {
      await navigator.clipboard.writeText(image.prompt)
      setCopied(true)
    }
  }

  if (!isOpen || !image) return null

  const isGenerated = image.type === 'generated'
  const params = image.generation_params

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
          <h2 id="modal-title">Image Details</h2>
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

        <div className={styles.content}>
          <div className={styles.typeRow}>
            <span className={`${styles.badge} ${isGenerated ? styles.badgeGenerated : styles.badgeUploaded}`}>
              {isGenerated ? (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                  Generated
                </>
              ) : (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                  Uploaded
                </>
              )}
            </span>
            <span className={styles.date}>
              {new Date(image.created_at).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          {isGenerated && image.prompt && (
            <>
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <h3>Prompt</h3>
                  <button
                    className={styles.copyBtn}
                    onClick={handleCopyPrompt}
                    aria-label="Copy prompt"
                  >
                    {copied ? (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M20 6L9 17l-5-5" />
                        </svg>
                        Copied
                      </>
                    ) : (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                        </svg>
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className={styles.prompt}>{image.prompt}</p>
              </div>

              {params?.negative_prompt && (
                <div className={styles.section}>
                  <h3>Negative Prompt</h3>
                  <p className={styles.prompt}>{params.negative_prompt}</p>
                </div>
              )}

              {params && (
                <div className={styles.section}>
                  <h3>Generation Parameters</h3>
                  <div className={styles.paramsGrid}>
                    {params.model && (
                      <div className={styles.paramItem}>
                        <span className={styles.paramLabel}>Model</span>
                        <span className={styles.paramValue}>{params.model}</span>
                      </div>
                    )}
                    <div className={styles.paramItem}>
                      <span className={styles.paramLabel}>Steps</span>
                      <span className={styles.paramValue}>
                        {params.num_inference_steps ?? 'default'}
                      </span>
                    </div>
                    <div className={styles.paramItem}>
                      <span className={styles.paramLabel}>Guidance</span>
                      <span className={styles.paramValue}>{params.guidance_scale}</span>
                    </div>
                    <div className={styles.paramItem}>
                      <span className={styles.paramLabel}>Size</span>
                      <span className={styles.paramValue}>512×512</span>
                    </div>
                    {params.seed != null && (
                      <div className={styles.paramItem}>
                        <span className={styles.paramLabel}>Seed</span>
                        <span className={styles.paramValue}>{params.seed}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {!isGenerated && (
            <div className={styles.section}>
              <p className={styles.uploadedInfo}>
                This image was uploaded from your device.
              </p>
            </div>
          )}
        </div>

        <div className={styles.footer}>
          <button onClick={onClose} className={styles.doneBtn}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
