import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useDropzone } from 'react-dropzone'
import { projectsApi, imagesApi, ProjectDetail as ProjectDetailType, Image } from '../api/client'
import styles from './ProjectDetail.module.css'

export default function ProjectDetail() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const [project, setProject] = useState<ProjectDetailType | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)

  const loadProject = useCallback(async () => {
    if (!projectId) return
    try {
      const res = await projectsApi.get(parseInt(projectId))
      setProject(res.data)
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    loadProject()
  }, [loadProject])

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (!projectId || acceptedFiles.length === 0) return
      setUploading(true)
      try {
        await imagesApi.upload(parseInt(projectId), acceptedFiles)
        await loadProject()
      } finally {
        setUploading(false)
      }
    },
    [projectId, loadProject]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp'] },
    noClick: true,
  })

  const toggleImageSelection = async (image: Image) => {
    await imagesApi.toggleSelect(image.id, !image.is_selected)
    await loadProject()
  }

  const deleteImage = async (imageId: number) => {
    if (!confirm('Delete this image?')) return
    await imagesApi.delete(imageId)
    await loadProject()
  }

  const deleteProject = async () => {
    if (!projectId || !confirm('Delete this project and all its contents?')) return
    await projectsApi.delete(parseInt(projectId))
    navigate('/')
  }

  if (loading) {
    return <div className={styles.loading}>Loading project...</div>
  }

  if (!project) {
    return (
      <div className={styles.notFound}>
        <p>Project not found</p>
        <Link to="/">Back to projects</Link>
      </div>
    )
  }

  return (
    <div className={styles.container} {...getRootProps()}>
      <input {...getInputProps()} />

      {isDragActive && (
        <div className={styles.dropOverlay}>
          <p>Drop images to upload</p>
        </div>
      )}

      <div className={styles.header}>
        <div>
          <Link to="/" className={styles.backLink}>
            ← Projects
          </Link>
          <h1>{project.name}</h1>
          {project.description && (
            <p className={styles.description}>{project.description}</p>
          )}
        </div>
        <div className={styles.actions}>
          <button onClick={deleteProject} className={styles.deleteBtn}>
            Delete Project
          </button>
        </div>
      </div>

      <div className={styles.grid}>
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>Images</h2>
            <label className={styles.uploadBtn}>
              {uploading ? 'Uploading...' : '+ Upload'}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  if (e.target.files) {
                    onDrop(Array.from(e.target.files))
                  }
                }}
                hidden
              />
            </label>
          </div>

          {project.images.length === 0 ? (
            <div className={styles.empty}>
              <p>No images yet</p>
              <p className={styles.hint}>
                Drag & drop images here or click Upload
              </p>
            </div>
          ) : (
            <div className={styles.imageGrid}>
              {project.images.map((image) => (
                <div
                  key={image.id}
                  className={`${styles.imageCard} ${image.is_selected ? styles.selected : ''}`}
                >
                  <img
                    src={imagesApi.getFileUrl(image.id)}
                    alt=""
                    className={styles.imagePreview}
                  />
                  <div className={styles.imageOverlay}>
                    <button
                      onClick={() => toggleImageSelection(image)}
                      className={styles.selectBtn}
                      title={image.is_selected ? 'Deselect' : 'Select'}
                    >
                      {image.is_selected ? '✓' : '○'}
                    </button>
                    <button
                      onClick={() => deleteImage(image.id)}
                      className={styles.imageDeleteBtn}
                      title="Delete"
                    >
                      ×
                    </button>
                  </div>
                  {image.mask_path && (
                    <span className={styles.maskBadge}>Masked</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>Meshes</h2>
            <button
              className={styles.generateBtn}
              disabled={project.images.filter((i) => i.is_selected).length === 0}
              title={
                project.images.filter((i) => i.is_selected).length === 0
                  ? 'Select at least one image'
                  : 'Generate mesh from selected images'
              }
            >
              Generate Mesh
            </button>
          </div>

          {project.meshes.length === 0 ? (
            <div className={styles.empty}>
              <p>No meshes yet</p>
              <p className={styles.hint}>
                Select images and click Generate Mesh
              </p>
            </div>
          ) : (
            <div className={styles.meshList}>
              {project.meshes.map((mesh) => (
                <div key={mesh.id} className={styles.meshCard}>
                  <div className={styles.meshIcon}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2L2 7l10 5 10-5-10-5z" />
                      <path d="M2 17l10 5 10-5" />
                      <path d="M2 12l10 5 10-5" />
                    </svg>
                  </div>
                  <div className={styles.meshInfo}>
                    <span className={styles.meshVersion}>
                      v{mesh.current_version}
                    </span>
                    <span className={styles.meshDate}>
                      {new Date(mesh.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {mesh.validation_result && (
                    <span
                      className={`${styles.validationBadge} ${
                        mesh.validation_result.passed
                          ? styles.passed
                          : styles.failed
                      }`}
                    >
                      {mesh.validation_result.passed ? 'Valid' : 'Issues'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
