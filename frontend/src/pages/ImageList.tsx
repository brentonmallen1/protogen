import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { imagesApi, Image } from '../api/client'
import styles from './ImageList.module.css'

export default function ImageList() {
  const [images, setImages] = useState<Image[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadImages = async () => {
      try {
        const res = await imagesApi.list()
        setImages(res.data)
      } finally {
        setLoading(false)
      }
    }
    loadImages()
  }, [])

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffHours / 24)

    if (diffHours < 1) return 'Just now'
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString()
  }

  if (loading) {
    return <div className={styles.loading}>Loading images...</div>
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1>All Images</h1>
        <p className={styles.subtitle}>{images.length} images across all projects</p>
      </div>

      {images.length === 0 ? (
        <div className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
          </div>
          <h2 className={styles.emptyTitle}>No images yet</h2>
          <p className={styles.emptyDesc}>
            Upload images to a project to see them here.
          </p>
          <Link to="/" className={styles.linkBtn}>
            Go to Projects
          </Link>
        </div>
      ) : (
        <div className={styles.grid}>
          {images.map((image) => (
            <Link
              key={image.id}
              to={`/projects/${image.project_id}`}
              className={styles.card}
            >
              <div className={styles.imageWrapper}>
                <img
                  src={imagesApi.getFileUrl(image.id)}
                  alt=""
                  className={styles.image}
                  loading="lazy"
                />
                {image.mask_path && (
                  <span className={styles.maskBadge}>Masked</span>
                )}
                {image.mesh_count > 0 && (
                  <span className={styles.meshCountBadge}>{image.mesh_count}</span>
                )}
              </div>
              <div className={styles.cardInfo}>
                <span className={styles.cardDate}>{formatDate(image.created_at)}</span>
                <span className={styles.cardStats}>
                  {image.mesh_count} {image.mesh_count === 1 ? 'mesh' : 'meshes'}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
