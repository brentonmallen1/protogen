import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { meshesApi, imagesApi, Mesh } from '../api/client'
import styles from './MeshList.module.css'

export default function MeshList() {
  const [meshes, setMeshes] = useState<Mesh[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadMeshes = async () => {
      try {
        const res = await meshesApi.list()
        setMeshes(res.data)
      } finally {
        setLoading(false)
      }
    }
    loadMeshes()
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
    return <div className={styles.loading}>Loading meshes...</div>
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1>All Meshes</h1>
        <p className={styles.subtitle}>{meshes.length} meshes across all projects</p>
      </div>

      {meshes.length === 0 ? (
        <div className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 2L2 7l10 5 10-5-10-5z" />
              <path d="M2 17l10 5 10-5" />
              <path d="M2 12l10 5 10-5" />
            </svg>
          </div>
          <h2 className={styles.emptyTitle}>No meshes yet</h2>
          <p className={styles.emptyDesc}>
            Generate meshes from images in a project to see them here.
          </p>
          <Link to="/" className={styles.linkBtn}>
            Go to Projects
          </Link>
        </div>
      ) : (
        <div className={styles.list}>
          {meshes.map((mesh) => (
            <Link
              key={mesh.id}
              to={`/projects/${mesh.project_id}`}
              className={styles.card}
            >
              <div className={styles.thumbnail}>
                <img
                  src={imagesApi.getFileUrl(mesh.image_id)}
                  alt=""
                  className={styles.thumbImage}
                  loading="lazy"
                />
              </div>
              <div className={styles.cardContent}>
                <div className={styles.meshInfo}>
                  <span className={styles.meshLabel}>Mesh #{mesh.id}</span>
                  <span className={styles.meshVersion}>v{mesh.current_version}</span>
                </div>
                <div className={styles.meshMeta}>
                  <span className={styles.cardDate}>{formatDate(mesh.created_at)}</span>
                  {mesh.validation_result && (
                    <span className={`${styles.validationBadge} ${mesh.validation_result.passed ? styles.passed : styles.failed}`}>
                      {mesh.validation_result.passed ? 'Valid' : 'Issues'}
                    </span>
                  )}
                </div>
              </div>
              <div className={styles.cardIcon} aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
