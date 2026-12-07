import axios from 'axios'
import { useAuthStore } from '../stores/authStore'

const api = axios.create({
  baseURL: '/api',
})

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export interface Project {
  id: number
  name: string
  description: string | null
  image_prompt: string | null
  created_at: string
  updated_at: string
  image_count: number
  mesh_count: number
}

export interface ProjectDetail extends Project {
  images: Image[]
  meshes: Mesh[]
}

export interface ImageGenerationParams {
  model?: string
  negative_prompt?: string | null
  num_inference_steps?: number
  guidance_scale: number
  seed?: number | null
}

export interface ImageModel {
  id: string
  name: string
  repo: string
  default_steps: number
}

export interface Image {
  id: number
  project_id: number
  type: 'uploaded' | 'generated'
  file_path: string
  mask_path: string | null
  prompt: string | null
  generation_params: ImageGenerationParams | null
  is_selected: boolean
  created_at: string
  mesh_count: number
}

export interface ValidationCheck {
  status: 'pass' | 'warn' | 'fail'
  label: string
  value: boolean | number
  message: string
  severity: 'critical' | 'warning' | 'advisory'
  threshold?: number
  unit?: string
}

export interface ValidationStats {
  vertices: number
  faces: number
  edges: number
  volume_mm3: number
  surface_area_mm2: number
  bounding_box: {
    x: number
    y: number
    z: number
    unit: string
  }
}

export interface ValidationResult {
  version: number
  passed: boolean
  summary: string
  timestamp: string
  checks: Record<string, ValidationCheck>
  stats: ValidationStats
}

export interface Mesh {
  id: number
  project_id: number
  image_id: number
  preset_id: number | null
  file_path: string
  validation_result: ValidationResult | null
  current_version: number
  created_at: string
}

export interface MeshVersion {
  id: number
  mesh_id: number
  version: number
  file_path: string
  operation: string
  created_at: string
}

export interface RepairConfig {
  remove_non_manifold?: boolean
  fill_holes?: boolean
  fix_normals?: boolean
  isotropic_remesh?: boolean
  target_edge_length?: number
  decimate?: boolean
  target_face_count?: number
  enforce_scale?: boolean
  target_bbox_mm?: number
  voxel_remesh?: boolean
  voxel_size?: number
}

export interface RepairRequest {
  config: RepairConfig
  auto_validate?: boolean
}

export type ExportFormat = 'stl' | 'obj' | 'glb' | '3mf'
export type ExportUnit = 'mm' | 'inch'

export interface ExportRequest {
  format: ExportFormat
  unit: ExportUnit
  scale: number
}

export interface ExportPreview {
  mesh_id: number
  version: number
  filename: string
  stats: {
    vertices: number
    faces: number
    bounds_mm: { x: number; y: number; z: number }
    volume_mm3: number | null
  }
  estimated_sizes: Record<ExportFormat, number>
}

export interface Job {
  id: number
  type: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  progress: number
  stage: string | null
  result: Record<string, unknown> | null
  entity_type: string | null
  entity_id: number | null
  created_at: string
  updated_at: string
}

export const projectsApi = {
  list: () => api.get<Project[]>('/projects'),
  get: (id: number) => api.get<ProjectDetail>(`/projects/${id}`),
  create: (data: { name: string; description?: string }) =>
    api.post<Project>('/projects', data),
  update: (id: number, data: { name?: string; description?: string; image_prompt?: string }) =>
    api.patch<Project>(`/projects/${id}`, data),
  delete: (id: number) => api.delete(`/projects/${id}`),
}

export const imagesApi = {
  list: (params?: { project_id?: number }) =>
    api.get<Image[]>('/images', { params }),
  upload: (projectId: number, files: File[]) => {
    const formData = new FormData()
    files.forEach((file) => formData.append('files', file))
    return api.post<Image[]>(`/projects/${projectId}/images/upload`, formData)
  },
  get: (id: number) => api.get<Image>(`/images/${id}`),
  getFileUrl: (id: number) => `/api/images/${id}/file`,
  getMaskUrl: (id: number) => `/api/images/${id}/mask`,
  getMaskedUrl: (id: number) => `/api/images/${id}/masked`,
  toggleSelect: (id: number, isSelected: boolean) =>
    api.patch<Image>(`/images/${id}/select`, { is_selected: isSelected }),
  delete: (id: number) => api.delete(`/images/${id}`),
  saveMask: (id: number, maskBlob: Blob) => {
    const formData = new FormData()
    formData.append('mask', maskBlob, 'mask.png')
    return api.put<Image>(`/images/${id}/mask`, formData)
  },
  removeBackground: (id: number) => api.post<Job>(`/images/${id}/regenerate-mask`),
  generate: (projectId: number, data: ImageGenerationRequest) =>
    api.post<Job>(`/projects/${projectId}/images/generate`, data),
  listModels: () => api.get<ImageModel[]>('/image-models'),
  getPreprocessPreview: (id: number, config: PreprocessConfig) =>
    api.post(`/images/${id}/preprocess-preview`, config, { responseType: 'blob' }),
}

export const jobsApi = {
  get: (id: number) => api.get<Job>(`/jobs/${id}`),
  list: (params?: { entity_type?: string; entity_id?: number; status?: string }) =>
    api.get<Job[]>('/jobs', { params }),
  cancel: (id: number) => api.post<Job>(`/jobs/${id}/cancel`),
}

export interface PreprocessConfig {
  border_ratio: number
}

export interface GenerationConfig {
  num_inference_steps: number
  guidance_scale: number
  octree_resolution: number
  seed?: number | null
  border_ratio?: number
}

export type ViewType = 'front' | 'back' | 'left' | 'right'

export interface ImageViewAssignment {
  image_id: number
  view?: ViewType
}

export interface MeshGenerateRequest {
  image_id?: number
  images?: ImageViewAssignment[]
  preset_id?: number | null
  config?: GenerationConfig | null
}

export interface ImageGenerationRequest {
  prompt: string
  model?: string
  negative_prompt?: string
  num_inference_steps?: number
  guidance_scale?: number
  seed?: number | null
}

export const meshesApi = {
  list: (params?: { project_id?: number; image_id?: number }) =>
    api.get<Mesh[]>('/meshes', { params }),
  generate: (projectId: number, data: MeshGenerateRequest) =>
    api.post<Job>(`/projects/${projectId}/meshes/generate`, data),
  get: (id: number) => api.get<Mesh>(`/meshes/${id}`),
  getFileUrl: (id: number) => `/api/meshes/${id}/file`,
  delete: (id: number) => api.delete(`/meshes/${id}`),
  validate: (id: number) => api.post<Job>(`/meshes/${id}/validate`),
  getValidation: (id: number) => api.get<ValidationResult>(`/meshes/${id}/validation`),
  getVersions: (id: number) => api.get<MeshVersion[]>(`/meshes/${id}/versions`),
  getVersionFileUrl: (meshId: number, version: number) =>
    `/api/meshes/${meshId}/versions/${version}/file`,
  repair: (id: number, config: RepairConfig, autoValidate = true) =>
    api.post<Job>(`/meshes/${id}/repair`, { config, auto_validate: autoValidate }),
  undo: (id: number) => api.post<Mesh>(`/meshes/${id}/undo`),
  redo: (id: number) => api.post<Mesh>(`/meshes/${id}/redo`),
  getExportPreview: (id: number) => api.get<ExportPreview>(`/meshes/${id}/export/preview`),
  exportMesh: (id: number, request: ExportRequest) =>
    api.post(`/meshes/${id}/export`, request, { responseType: 'blob' }),
}

export const authApi = {
  login: (username: string, password: string) => {
    const formData = new URLSearchParams()
    formData.append('username', username)
    formData.append('password', password)
    return api.post<{ access_token: string; token_type: string }>(
      '/auth/login',
      formData,
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }
    )
  },
  getInfo: () => api.get<{
    version: string
    auth_enabled: boolean
    device: string
    pymeshlab_available: boolean
    default_image_model: string
    default_image_prompt: string
  }>('/info'),
}

export default api
