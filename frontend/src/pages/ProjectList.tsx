import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi, Project } from '../api/client'
import NewProjectModal from '../components/NewProjectModal/NewProjectModal'
import styles from './ProjectList.module.css'

export default function ProjectList() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)

  const loadProjects = async () => {
    try {
      const res = await projectsApi.list()
      setProjects(res.data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProjects()
  }, [])

  const handleProjectCreated = () => {
    setShowModal(false)
    loadProjects()
  }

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
    return <div className={styles.loading}>Loading projects...</div>
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1>Projects</h1>
        <button onClick={() => setShowModal(true)} className={styles.newBtn}>
          + New Project
        </button>
      </div>

      {projects.length === 0 ? (
        <div className={styles.empty}>
          <p>No projects yet</p>
          <button onClick={() => setShowModal(true)} className={styles.newBtn}>
            Create your first project
          </button>
        </div>
      ) : (
        <div className={styles.grid}>
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className={styles.card}
            >
              <div className={styles.cardIcon}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <h3 className={styles.cardTitle}>{project.name}</h3>
              {project.description && (
                <p className={styles.cardDesc}>{project.description}</p>
              )}
              <div className={styles.cardMeta}>
                <span>{project.image_count} images</span>
                <span>{project.mesh_count} meshes</span>
              </div>
              <div className={styles.cardTime}>
                Updated {formatDate(project.updated_at)}
              </div>
            </Link>
          ))}
        </div>
      )}

      {showModal && (
        <NewProjectModal
          onClose={() => setShowModal(false)}
          onCreated={handleProjectCreated}
        />
      )}
    </div>
  )
}
