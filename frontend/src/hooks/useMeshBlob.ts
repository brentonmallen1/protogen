import { useEffect, useState, useRef } from 'react'
import api from '../api/client'

interface UseMeshBlobResult {
  blobUrl: string | null
  fileSize: number | null
  loading: boolean
  error: string | null
}

export function useMeshBlob(meshId: number | null, version?: number): UseMeshBlobResult {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [fileSize, setFileSize] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const currentUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!meshId) {
      setBlobUrl(null)
      setFileSize(null)
      setLoading(false)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    const fetchMesh = async () => {
      try {
        const response = await api.get(`/meshes/${meshId}/file`, {
          responseType: 'blob',
          params: { v: version || 1 },
        })

        if (cancelled) return

        if (currentUrlRef.current) {
          URL.revokeObjectURL(currentUrlRef.current)
        }

        const blob = response.data as Blob
        const url = URL.createObjectURL(blob)
        currentUrlRef.current = url
        setBlobUrl(url)
        setFileSize(blob.size)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to load mesh')
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    fetchMesh()

    return () => {
      cancelled = true
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current)
        currentUrlRef.current = null
      }
    }
  }, [meshId, version])

  return { blobUrl, fileSize, loading, error }
}
