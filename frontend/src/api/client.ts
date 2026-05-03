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
  created_at: string
  updated_at: string
  image_count: number
  mesh_count: number
}

export interface ProjectDetail extends Project {
  images: Image[]
  meshes: Mesh[]
}

export interface Image {
  id: number
  project_id: number
  type: 'uploaded' | 'generated'
  file_path: string
  mask_path: string | null
  prompt: string | null
  is_selected: boolean
  created_at: string
}

export interface Mesh {
  id: number
  preset_id: number | null
  file_path: string
  validation_result: Record<string, unknown> | null
  current_version: number
  created_at: string
}

export const projectsApi = {
  list: () => api.get<Project[]>('/projects'),
  get: (id: number) => api.get<ProjectDetail>(`/projects/${id}`),
  create: (data: { name: string; description?: string }) =>
    api.post<Project>('/projects', data),
  update: (id: number, data: { name?: string; description?: string }) =>
    api.patch<Project>(`/projects/${id}`, data),
  delete: (id: number) => api.delete(`/projects/${id}`),
}

export const imagesApi = {
  upload: (projectId: number, files: File[]) => {
    const formData = new FormData()
    files.forEach((file) => formData.append('files', file))
    return api.post<Image[]>(`/projects/${projectId}/images/upload`, formData)
  },
  get: (id: number) => api.get<Image>(`/images/${id}`),
  getFileUrl: (id: number) => `/api/images/${id}/file`,
  getMaskUrl: (id: number) => `/api/images/${id}/mask`,
  toggleSelect: (id: number, isSelected: boolean) =>
    api.patch<Image>(`/images/${id}/select`, { is_selected: isSelected }),
  delete: (id: number) => api.delete(`/images/${id}`),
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
  getInfo: () => api.get<{ version: string; auth_enabled: boolean; device: string }>('/info'),
}

export default api
