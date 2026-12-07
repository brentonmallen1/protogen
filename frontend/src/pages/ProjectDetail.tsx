import { useState, useEffect, useCallback, useMemo } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useDropzone } from 'react-dropzone'
import { projectsApi, imagesApi, meshesApi, authApi, ProjectDetail as ProjectDetailType, GenerationConfig, MeshVersion, ImageGenerationRequest, Image, ImageViewAssignment } from '../api/client'
import { MaskEditorModal, useMaskEditorStore } from '../components/MaskEditorModal'
import { MeshViewer } from '../components/MeshViewer'
import { GenerationConfigModal } from '../components/GenerationConfigModal'
import { ValidationPanel } from '../components/ValidationPanel'
import RepairControls from '../components/RepairControls'
import VersionHistory from '../components/VersionHistory'
import { useJobQueueStore } from '../stores/jobQueueStore'
import JobProgress from '../components/JobProgress/JobProgress'
import { AddImageModal } from '../components/AddImageModal'
import { ImageInfoModal } from '../components/ImageInfoModal'
import styles from './ProjectDetail.module.css'

export default function ProjectDetail() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const [project, setProject] = useState<ProjectDetailType | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [selectedImageIds, setSelectedImageIds] = useState<number[]>([])
  const [selectedMeshId, setSelectedMeshId] = useState<number | null>(null)
  const [showConfigModal, setShowConfigModal] = useState(false)
  const [showAddImageModal, setShowAddImageModal] = useState(false)
  const [infoImage, setInfoImage] = useState<Image | null>(null)
  const [meshVersions, setMeshVersions] = useState<MeshVersion[]>([])
  const openMaskEditor = useMaskEditorStore((s) => s.openEditor)

  const jobs = useJobQueueStore((s) => s.jobs)
  const addJob = useJobQueueStore((s) => s.addJob)
  const cancelJob = useJobQueueStore((s) => s.cancelJob)
  const addToast = useJobQueueStore((s) => s.addToast)

  const [shownCompletionToasts, setShownCompletionToasts] = useState<Set<number>>(new Set())
  const [newlyCreatedVersion, setNewlyCreatedVersion] = useState<number | undefined>()
  const [validationJustUpdated, setValidationJustUpdated] = useState(false)
  const [sidebarTab, setSidebarTab] = useState<'validate' | 'repair' | 'history'>('validate')
  const [appInfo, setAppInfo] = useState<{ default_image_model: string; default_image_prompt: string } | null>(null)
  const [editingProjectPrompt, setEditingProjectPrompt] = useState(false)
  const [projectPromptDraft, setProjectPromptDraft] = useState('')

  const activeJobForProject = jobs.find(
    (j) => j.projectId === parseInt(projectId || '0') &&
           j.type === 'generate_mesh' &&
           (j.status === 'pending' || j.status === 'running')
  )

  const activeValidationJob = jobs.find(
    (j) => j.type === 'validate' &&
           j.meshId === selectedMeshId &&
           (j.status === 'pending' || j.status === 'running')
  )

  const activeRepairJob = jobs.find(
    (j) => j.type === 'repair' &&
           j.meshId === selectedMeshId &&
           (j.status === 'pending' || j.status === 'running')
  )

  const activeImageGenJob = jobs.find(
    (j) => j.projectId === parseInt(projectId || '0') &&
           j.type === 'generate_image' &&
           (j.status === 'pending' || j.status === 'running')
  )

  useEffect(() => {
    const completedMeshJob = jobs.find(
      (j) => j.projectId === parseInt(projectId || '0') &&
             j.type === 'generate_mesh' &&
             j.status === 'completed' &&
             j.result?.mesh_id &&
             !shownCompletionToasts.has(j.id)
    )
    if (completedMeshJob) {
      setShownCompletionToasts((prev) => new Set(prev).add(completedMeshJob.id))
      addToast({
        type: 'success',
        message: 'Mesh generated',
        jobId: completedMeshJob.id,
      })
      loadProject()
      if (completedMeshJob.result?.mesh_id) {
        setSelectedMeshId(completedMeshJob.result.mesh_id as number)
      }
    }
    const completedImageJob = jobs.find(
      (j) => j.projectId === parseInt(projectId || '0') &&
             j.type === 'generate_image' &&
             j.status === 'completed' &&
             j.result?.image_id &&
             !shownCompletionToasts.has(j.id)
    )
    if (completedImageJob) {
      setShownCompletionToasts((prev) => new Set(prev).add(completedImageJob.id))
      addToast({
        type: 'success',
        message: 'Image generated',
        jobId: completedImageJob.id,
      })
      loadProject()
      if (completedImageJob.result?.image_id) {
        setSelectedImageIds([completedImageJob.result.image_id as number])
      }
    }
    const completedValidation = jobs.find(
      (j) => j.type === 'validate' && j.status === 'completed' && j.meshId === selectedMeshId && !shownCompletionToasts.has(j.id)
    )
    if (completedValidation) {
      setShownCompletionToasts((prev) => new Set(prev).add(completedValidation.id))
      setValidationJustUpdated(true)
      setTimeout(() => setValidationJustUpdated(false), 3000)
      loadProject()
    }
    const completedRepair = jobs.find(
      (j) => j.type === 'repair' && j.status === 'completed' && j.meshId === selectedMeshId
    )
    if (completedRepair && !shownCompletionToasts.has(completedRepair.id)) {
      setShownCompletionToasts((prev) => new Set(prev).add(completedRepair.id))
      const version = completedRepair.result?.version as number | undefined
      if (version) {
        setNewlyCreatedVersion(version)
        setTimeout(() => setNewlyCreatedVersion(undefined), 5000)
      }
      if (completedRepair.result?.validation) {
        setValidationJustUpdated(true)
        setTimeout(() => setValidationJustUpdated(false), 3000)
      }
      addToast({
        type: 'success',
        message: version ? `Repair complete — v${version} created` : 'Repair complete',
        jobId: completedRepair.id,
      })
      ;(async () => {
        await loadProject()
        await loadMeshVersions(selectedMeshId)
      })()
    }
  }, [jobs, projectId, selectedMeshId, shownCompletionToasts, addToast])

  const loadMeshVersions = useCallback(async (meshId: number | null) => {
    if (!meshId) {
      setMeshVersions([])
      return
    }
    try {
      const res = await meshesApi.getVersions(meshId)
      setMeshVersions(res.data)
    } catch {
      setMeshVersions([])
    }
  }, [])

  useEffect(() => {
    loadMeshVersions(selectedMeshId)
  }, [selectedMeshId, loadMeshVersions])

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

  useEffect(() => {
    authApi.getInfo()
      .then((res) => setAppInfo({
        default_image_model: res.data.default_image_model,
        default_image_prompt: res.data.default_image_prompt,
      }))
      .catch(() => {})
  }, [])

  // Auto-select first image when project loads
  useEffect(() => {
    if (project?.images.length && selectedImageIds.length === 0) {
      setSelectedImageIds([project.images[0].id])
    }
  }, [project?.images, selectedImageIds.length])

  // Primary selected image (first in selection) for mesh filtering
  const primarySelectedId = selectedImageIds[0] ?? null
  const selectedImage = project?.images.find((i) => i.id === primarySelectedId)
  const selectedImages = useMemo(
    () => project?.images.filter((i) => selectedImageIds.includes(i.id)) || [],
    [project?.images, selectedImageIds]
  )
  const meshesForSelectedImage = useMemo(
    () => project?.meshes.filter((m) => m.image_id === primarySelectedId) || [],
    [project?.meshes, primarySelectedId]
  )

  // Auto-select mesh when image changes or current selection becomes invalid
  useEffect(() => {
    if (meshesForSelectedImage.length > 0) {
      const isCurrentSelectionValid = selectedMeshId && meshesForSelectedImage.some((m) => m.id === selectedMeshId)
      if (!isCurrentSelectionValid) {
        const latestMesh = meshesForSelectedImage[meshesForSelectedImage.length - 1]
        setSelectedMeshId(latestMesh.id)
      }
    } else {
      setSelectedMeshId(null)
    }
  }, [meshesForSelectedImage, selectedMeshId])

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

  const selectImage = (imageId: number, event?: React.MouseEvent) => {
    const isMultiSelect = event?.shiftKey || event?.metaKey || event?.ctrlKey

    if (isMultiSelect) {
      setSelectedImageIds((prev) => {
        if (prev.includes(imageId)) {
          const filtered = prev.filter((id) => id !== imageId)
          return filtered.length > 0 ? filtered : [imageId]
        }
        if (prev.length >= 4) return prev
        return [...prev, imageId]
      })
    } else {
      setSelectedImageIds([imageId])
    }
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

  const deleteMesh = async (meshId: number, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('Delete this mesh?')) return
    await meshesApi.delete(meshId)
    if (selectedMeshId === meshId) {
      setSelectedMeshId(null)
    }
    await loadProject()
  }

  const allSelectedHaveMasks = selectedImages.every((img) => img.mask_path)

  const handleGenerateClick = () => {
    if (!allSelectedHaveMasks || selectedImages.length === 0) return
    setShowConfigModal(true)
  }

  const handleGenerate = async (config: GenerationConfig, viewAssignments?: ImageViewAssignment[]) => {
    if (!project || !projectId || selectedImages.length === 0 || !allSelectedHaveMasks) return

    setShowConfigModal(false)

    try {
      const isMultiView = selectedImages.length > 1

      const res = await meshesApi.generate(parseInt(projectId), isMultiView
        ? { images: viewAssignments || selectedImages.map((img, i) => ({
            image_id: img.id,
            view: (['front', 'back', 'left', 'right'] as const)[i],
          })),
          config }
        : { image_id: selectedImages[0].id, config }
      )
      addJob({
        id: res.data.id,
        type: 'generate_mesh',
        status: 'running',
        progress: 0,
        stage: 'Starting...',
        projectId: parseInt(projectId),
        projectName: project.name,
      })
    } catch (err) {
      console.error('Failed to start mesh generation:', err)
    }
  }

  const handleUploadImages = async (files: File[]) => {
    if (!projectId) return
    await imagesApi.upload(parseInt(projectId), files)
    await loadProject()
  }

  const handleGenerateImage = async (request: ImageGenerationRequest) => {
    if (!project || !projectId) return

    try {
      const res = await imagesApi.generate(parseInt(projectId), request)
      addJob({
        id: res.data.id,
        type: 'generate_image',
        status: 'running',
        progress: 0,
        stage: 'Starting...',
        projectId: parseInt(projectId),
        projectName: project.name,
      })
    } catch (err) {
      console.error('Failed to start image generation:', err)
    }
  }

  const handleEditProjectPrompt = () => {
    setProjectPromptDraft(project?.image_prompt || '')
    setEditingProjectPrompt(true)
  }

  const handleSaveProjectPrompt = async () => {
    if (!projectId) return
    try {
      await projectsApi.update(parseInt(projectId), { image_prompt: projectPromptDraft })
      await loadProject()
      setEditingProjectPrompt(false)
    } catch (err) {
      console.error('Failed to save project prompt:', err)
    }
  }

  const handleValidate = async () => {
    if (!selectedMeshId || !project || !projectId) return

    try {
      const res = await meshesApi.validate(selectedMeshId)
      addJob({
        id: res.data.id,
        type: 'validate',
        status: 'running',
        progress: 0,
        stage: 'Starting...',
        projectId: parseInt(projectId),
        projectName: project.name,
        meshId: selectedMeshId,
      })
    } catch (err) {
      console.error('Failed to start validation:', err)
    }
  }

  const handleRepairStarted = (jobId: number) => {
    if (!project || !projectId || !selectedMeshId) return
    addJob({
      id: jobId,
      type: 'repair',
      status: 'running',
      progress: 0,
      stage: 'Starting...',
      projectId: parseInt(projectId),
      projectName: project.name,
      meshId: selectedMeshId,
    })
  }

  const handleUndo = async () => {
    if (!selectedMeshId) return
    try {
      await meshesApi.undo(selectedMeshId)
      await loadProject()
      await loadMeshVersions(selectedMeshId)
    } catch (err) {
      console.error('Failed to undo:', err)
    }
  }

  const handleRedo = async () => {
    if (!selectedMeshId) return
    try {
      await meshesApi.redo(selectedMeshId)
      await loadProject()
      await loadMeshVersions(selectedMeshId)
    } catch (err) {
      console.error('Failed to redo:', err)
    }
  }

  const selectedMesh = meshesForSelectedImage.find((m) => m.id === selectedMeshId)
  const maxVersion = meshVersions.length > 0
    ? Math.max(...meshVersions.map((v) => v.version))
    : selectedMesh?.current_version || 1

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
      <input {...getInputProps()} aria-label="Upload images" />

      {isDragActive && (
        <div className={styles.dropOverlay} role="status" aria-live="polite">
          <p>Drop images to upload</p>
        </div>
      )}

      <div className={styles.header}>
        <div className={styles.headerContent}>
          <Link to="/" className={styles.backLink}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            Projects
          </Link>
          <h1>{project.name}</h1>
          {project.description && (
            <p className={styles.description}>{project.description}</p>
          )}
        </div>
        <div className={styles.actions}>
          <button onClick={deleteProject} className={styles.deleteBtn} aria-label="Delete project">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
            Delete
          </button>
        </div>
      </div>

      <div className={styles.pageLayout}>
        {/* Left Sidebar - Images */}
        <aside className={styles.leftSidebar} aria-labelledby="images-heading">
          <div className={styles.leftSidebarHeader}>
            <h2 id="images-heading">Images</h2>
            <button
              className={styles.compactUploadBtn}
              onClick={() => setShowAddImageModal(true)}
              disabled={uploading || !!activeImageGenJob}
              title={activeImageGenJob ? 'Generating...' : 'Add image'}
              aria-label="Add image"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>

          <div className={styles.leftSidebarContent}>
            {project.images.length === 0 ? (
              <div className={styles.empty}>
                <div className={styles.emptyIcon} aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                </div>
                <p className={styles.emptyText}>No images</p>
                <p className={styles.hint}>Drag & drop or upload</p>
              </div>
            ) : (
              <div className={styles.imageGrid} role="list">
                {project.images.map((image) => {
                  const selectionIndex = selectedImageIds.indexOf(image.id)
                  const isSelected = selectionIndex !== -1
                  return (
                  <div
                    key={image.id}
                    className={`${styles.imageCard} ${isSelected ? styles.selected : ''}`}
                    role="listitem"
                    onClick={(e) => selectImage(image.id, e)}
                  >
                    <label
                      className={styles.multiSelectCheckbox}
                      onClick={(e) => e.stopPropagation()}
                      title="Add to multi-view selection"
                    >
                      <input
                        type="checkbox"
                        checked={isSelected && selectedImageIds.length > 1}
                        onChange={(e) => {
                          if (e.target.checked) {
                            if (!isSelected && selectedImageIds.length < 4) {
                              setSelectedImageIds((prev) => [...prev, image.id])
                            }
                          } else {
                            setSelectedImageIds((prev) => {
                              const filtered = prev.filter((id) => id !== image.id)
                              return filtered.length > 0 ? filtered : [image.id]
                            })
                          }
                        }}
                      />
                    </label>
                    <img
                      src={imagesApi.getFileUrl(image.id)}
                      alt={`Uploaded image ${image.id}`}
                      className={styles.imagePreview}
                      loading="lazy"
                    />
                    <div className={styles.imageOverlay}>
                      <button
                        onClick={(e) => { e.stopPropagation(); setInfoImage(image); }}
                        className={styles.imageInfoBtn}
                        aria-label="Image info"
                        title="Image info"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 16v-4M12 8h.01" />
                        </svg>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); openMaskEditor(image); }}
                        className={styles.editMaskBtn}
                        aria-label="Edit mask"
                        title="Edit mask"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M12 19l7-7 3 3-7 7-3-3z" />
                          <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                        </svg>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); deleteImage(image.id); }}
                        className={styles.imageDeleteBtn}
                        aria-label="Delete image"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                    {image.mesh_count > 0 && (
                      <span className={styles.meshCountBadge}>{image.mesh_count}</span>
                    )}
                    {image.mask_path && (
                      <span className={styles.maskBadge}>Masked</span>
                    )}
                    {isSelected && selectedImageIds.length > 1 && (
                      <span className={styles.selectionBadge}>{selectionIndex + 1}</span>
                    )}
                  </div>
                )})}
              </div>
            )}
          </div>

          <div className={styles.leftSidebarActions}>
            <button
              className={styles.generateBtn}
              onClick={handleGenerateClick}
              disabled={!allSelectedHaveMasks || selectedImages.length === 0 || activeJobForProject !== undefined}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
              {activeJobForProject ? 'Generating...' : 'Generate Mesh'}
            </button>
          </div>
        </aside>

        {/* Center Area - Mesh Viewer */}
        <main className={styles.centerArea}>
          {activeJobForProject && (
            <div className={styles.progressContainer}>
              <JobProgress
                progress={activeJobForProject.progress}
                stage={activeJobForProject.stage}
                status={activeJobForProject.status}
                details={activeJobForProject.details}
              />
              <button
                className={styles.cancelJobBtn}
                onClick={() => cancelJob(activeJobForProject.id)}
                aria-label="Cancel generation"
              >
                Cancel
              </button>
            </div>
          )}

          {meshesForSelectedImage.length === 0 ? (
            <div className={styles.centerEmpty}>
              <div className={styles.emptyIcon} aria-hidden="true">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <p className={styles.emptyText}>
                {selectedImage ? 'No meshes for this image' : 'Select an image'}
              </p>
              <p className={styles.hint} id="generate-hint">
                {selectedImage?.mask_path
                  ? 'Click Generate to create a 3D mesh'
                  : 'Add a mask first, then generate'}
              </p>
            </div>
          ) : (
            <div className={styles.meshViewerWrapper}>
              <div className={styles.meshViewerContainer}>
                <MeshViewer
                  meshId={selectedMeshId || meshesForSelectedImage[meshesForSelectedImage.length - 1].id}
                  meshes={meshesForSelectedImage}
                  onMeshChange={setSelectedMeshId}
                  className={styles.meshViewer}
                />
              </div>

              {meshesForSelectedImage.length >= 1 && (
                <div className={styles.meshSelector} role="listbox" aria-label="Select generated mesh">
                  {meshesForSelectedImage.map((mesh) => (
                    <div key={mesh.id} className={styles.meshSelectorItem}>
                      <button
                        className={`${styles.meshSelectorBtn} ${mesh.id === selectedMeshId ? styles.active : ''}`}
                        onClick={() => setSelectedMeshId(mesh.id)}
                        role="option"
                        aria-selected={mesh.id === selectedMeshId}
                      >
                        <span className={styles.dateLabel}>
                          {new Date(mesh.created_at).toLocaleDateString()}
                        </span>
                        <span
                          className={`${styles.validationDot} ${
                            mesh.validation_result
                              ? mesh.validation_result.passed ? styles.passed : styles.failed
                              : styles.unchecked
                          }`}
                          title={
                            mesh.validation_result
                              ? mesh.validation_result.passed ? 'Valid' : 'Has issues'
                              : 'Not validated'
                          }
                        />
                      </button>
                      <button
                        className={styles.meshDeleteBtn}
                        onClick={(e) => deleteMesh(mesh.id, e)}
                        aria-label={`Delete mesh from ${new Date(mesh.created_at).toLocaleDateString()}`}
                        title="Delete mesh"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Sidebar - Tools */}
        {selectedMesh ? (
          <aside className={styles.rightSidebar}>
            <div className={styles.sidebarTabs}>
              <button
                className={`${styles.sidebarTab} ${sidebarTab === 'validate' ? styles.active : ''}`}
                onClick={() => setSidebarTab('validate')}
                title="Validation"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 12l2 2 4-4" />
                  <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
                </svg>
                <span>Check</span>
                {selectedMesh.validation_result && (
                  <span className={`${styles.tabBadge} ${selectedMesh.validation_result.passed ? styles.success : styles.error}`} />
                )}
              </button>
              <button
                className={`${styles.sidebarTab} ${sidebarTab === 'repair' ? styles.active : ''}`}
                onClick={() => setSidebarTab('repair')}
                title="Repair"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                </svg>
                <span>Repair</span>
              </button>
              <button
                className={`${styles.sidebarTab} ${sidebarTab === 'history' ? styles.active : ''}`}
                onClick={() => setSidebarTab('history')}
                title="Version History"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 3v5h5" />
                  <path d="M3 8a9 9 0 1 0 3-5.5" />
                  <path d="M12 7v5l3 3" />
                </svg>
                <span>v{selectedMesh.current_version}</span>
              </button>
            </div>

            <div className={styles.sidebarContent}>
              {sidebarTab === 'validate' && (
                <ValidationPanel
                  meshId={selectedMesh.id}
                  validationResult={selectedMesh.validation_result}
                  onValidate={handleValidate}
                  isValidating={!!activeValidationJob}
                  progress={activeValidationJob?.progress}
                  stage={activeValidationJob?.stage}
                  justUpdated={validationJustUpdated}
                />
              )}
              {sidebarTab === 'repair' && (
                <RepairControls
                  meshId={selectedMesh.id}
                  validationResult={selectedMesh.validation_result}
                  onRepairStarted={handleRepairStarted}
                  isRepairing={!!activeRepairJob}
                />
              )}
              {sidebarTab === 'history' && (
                <VersionHistory
                  meshId={selectedMesh.id}
                  versions={meshVersions}
                  currentVersion={selectedMesh.current_version}
                  maxVersion={maxVersion}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  disabled={!!activeRepairJob}
                  newlyCreatedVersion={newlyCreatedVersion}
                />
              )}
            </div>
          </aside>
        ) : (
          <aside className={styles.rightSidebar}>
            <div className={styles.empty}>
              <div className={styles.emptyIcon} aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M9 12l2 2 4-4" />
                  <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
                </svg>
              </div>
              <p className={styles.emptyText}>No mesh selected</p>
              <p className={styles.hint}>Generate a mesh to see tools</p>
            </div>
          </aside>
        )}
      </div>

      <MaskEditorModal onSaved={loadProject} />
      <GenerationConfigModal
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        onGenerate={handleGenerate}
        selectedImages={selectedImages}
      />
      <AddImageModal
        isOpen={showAddImageModal}
        onClose={() => setShowAddImageModal(false)}
        onUpload={handleUploadImages}
        onGenerate={handleGenerateImage}
        appDefaultPrompt={appInfo?.default_image_prompt}
        projectPrompt={project?.image_prompt}
        defaultModel={appInfo?.default_image_model}
        onEditProjectPrompt={handleEditProjectPrompt}
      />
      <ImageInfoModal
        isOpen={infoImage !== null}
        image={infoImage}
        onClose={() => setInfoImage(null)}
      />

      {editingProjectPrompt && (
        <div className={styles.promptModalOverlay} onClick={() => setEditingProjectPrompt(false)}>
          <div className={styles.promptModal} onClick={(e) => e.stopPropagation()}>
            <h3>Project Image Prompt</h3>
            <p className={styles.promptHint}>
              This prompt will be appended to all image generation prompts in this project.
              Leave empty to use the app default.
            </p>
            <textarea
              value={projectPromptDraft}
              onChange={(e) => setProjectPromptDraft(e.target.value)}
              placeholder={appInfo?.default_image_prompt || 'Enter a system prompt...'}
              rows={3}
              autoFocus
            />
            <div className={styles.promptModalActions}>
              <button onClick={() => setEditingProjectPrompt(false)} className={styles.cancelBtn}>
                Cancel
              </button>
              <button onClick={handleSaveProjectPrompt} className={styles.saveBtn}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
