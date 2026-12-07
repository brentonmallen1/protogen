import {
  useRef,
  useEffect,
  useCallback,
  useState,
  forwardRef,
  useImperativeHandle,
} from 'react'
import type { Image } from '../../api/client'
import { imagesApi } from '../../api/client'
import type { EditorTool } from '../../stores/maskEditorStore'
import styles from './MaskEditorModal.module.css'

export interface MaskCanvasHandle {
  getMaskBlob: () => Promise<Blob>
  undo: () => void
  redo: () => void
  clear: () => void
  reloadMask: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  getZoom: () => number
}

interface Props {
  image: Image
  tool: EditorTool
  brushSize: number
  isCropping: boolean
  onDirtyChange: (dirty: boolean) => void
  onCropComplete: () => void
}

interface CropRect {
  startX: number
  startY: number
  endX: number
  endY: number
}

const MaskCanvas = forwardRef<MaskCanvasHandle, Props>(function MaskCanvas(
  { image, tool, brushSize, isCropping, onDirtyChange, onCropComplete },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const imageCanvasRef = useRef<HTMLCanvasElement>(null)
  const maskCanvasRef = useRef<HTMLCanvasElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)

  const [isDrawing, setIsDrawing] = useState(false)
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(null)
  const [history, setHistory] = useState<ImageData[]>([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [cropRect, setCropRect] = useState<CropRect | null>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [panStart, setPanStart] = useState({ x: 0, y: 0 })
  const [baseScale, setBaseScale] = useState(1)
  const [isLoaded, setIsLoaded] = useState(false)
  const [maskVersion, setMaskVersion] = useState(0)

  const saveToHistory = useCallback(() => {
    const maskCanvas = maskCanvasRef.current
    if (!maskCanvas) return

    const ctx = maskCanvas.getContext('2d')
    if (!ctx) return

    const imageData = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height)
    const newHistory = history.slice(0, historyIndex + 1)
    newHistory.push(imageData)

    if (newHistory.length > 50) {
      newHistory.shift()
    }

    setHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
    onDirtyChange(true)
  }, [history, historyIndex, onDirtyChange])

  const loadImage = useCallback(async () => {
    const imageCanvas = imageCanvasRef.current
    const maskCanvas = maskCanvasRef.current
    const overlayCanvas = overlayCanvasRef.current
    const container = containerRef.current
    if (!imageCanvas || !maskCanvas || !overlayCanvas || !container) return

    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.src = imagesApi.getFileUrl(image.id)

    await new Promise<void>((resolve, reject) => {
      img.onload = () => {
        const width = img.width
        const height = img.height

        imageCanvas.width = width
        imageCanvas.height = height
        maskCanvas.width = width
        maskCanvas.height = height
        overlayCanvas.width = width
        overlayCanvas.height = height

        // Initialize contexts with willReadFrequently for better getImageData performance
        maskCanvas.getContext('2d', { willReadFrequently: true })
        overlayCanvas.getContext('2d', { willReadFrequently: true })

        const containerWidth = Math.max(container.clientWidth - 32, 100)
        const containerHeight = Math.max(container.clientHeight - 32, 100)
        const displayScale = Math.min(
          containerWidth / width,
          containerHeight / height,
          1
        )

        setCanvasSize({ width, height })
        setBaseScale(Math.max(displayScale, 0.1))
        setZoom(1)
        setPan({ x: 0, y: 0 })

        const imageCtx = imageCanvas.getContext('2d')
        if (imageCtx) {
          imageCtx.drawImage(img, 0, 0, width, height)
        }

        resolve()
      }
      img.onerror = () => reject(new Error('Failed to load image'))
    })

    // Always try to load mask - it may have been generated after the image was loaded
    // Add cache-busting to ensure fresh mask is loaded
    const maskImg = new window.Image()
    maskImg.crossOrigin = 'anonymous'
    maskImg.src = `${imagesApi.getMaskUrl(image.id)}?t=${Date.now()}`

    await new Promise<void>((resolve) => {
      maskImg.onload = () => {
        const maskCtx = maskCanvas.getContext('2d')
        if (maskCtx) {
          maskCtx.drawImage(maskImg, 0, 0, maskCanvas.width, maskCanvas.height)
        }
        resolve()
      }
      maskImg.onerror = () => resolve()
    })

    const maskCtx = maskCanvas.getContext('2d')
    if (maskCtx) {
      const initialData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height)
      setHistory([initialData])
      setHistoryIndex(0)
    }

    setIsLoaded(true)
    setMaskVersion(v => v + 1)
  }, [image])

  useEffect(() => {
    setIsLoaded(false)
    let cancelled = false

    const tryLoad = () => {
      if (cancelled) return
      const container = containerRef.current
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) {
        requestAnimationFrame(tryLoad)
        return
      }
      loadImage().catch((err) => {
        console.error('MaskCanvas: Failed to load image:', err)
      })
    }

    requestAnimationFrame(tryLoad)
    return () => { cancelled = true }
  }, [loadImage])

  const renderMaskOverlay = useCallback(() => {
    if (!isLoaded) return

    const maskCanvas = maskCanvasRef.current
    const overlayCanvas = overlayCanvasRef.current
    if (!maskCanvas || !overlayCanvas) return

    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })
    const overlayCtx = overlayCanvas.getContext('2d', { willReadFrequently: true })
    if (!maskCtx || !overlayCtx) return

    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height)

    const maskData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height)
    const overlayData = overlayCtx.createImageData(maskData.width, maskData.height)

    for (let i = 0; i < maskData.data.length; i += 4) {
      const maskValue = maskData.data[i]
      if (maskValue > 128) {
        overlayData.data[i] = 191     // R - Nord red #BF616A
        overlayData.data[i + 1] = 97  // G
        overlayData.data[i + 2] = 106 // B
        overlayData.data[i + 3] = 150 // A - higher opacity for visibility
      }
    }

    overlayCtx.putImageData(overlayData, 0, 0)

    if (cursorPos && !isCropping) {
      const radius = brushSize / 2

      // Outer dark stroke (visible on light backgrounds)
      overlayCtx.strokeStyle = 'rgba(0, 0, 0, 0.8)'
      overlayCtx.lineWidth = 3
      overlayCtx.beginPath()
      overlayCtx.arc(cursorPos.x, cursorPos.y, radius, 0, Math.PI * 2)
      overlayCtx.stroke()

      // Inner colored stroke (visible on dark backgrounds)
      overlayCtx.strokeStyle = tool === 'brush' ? '#88C0D0' : '#BF616A'
      overlayCtx.lineWidth = 1.5
      overlayCtx.beginPath()
      overlayCtx.arc(cursorPos.x, cursorPos.y, radius, 0, Math.PI * 2)
      overlayCtx.stroke()

      // Center crosshair
      const crossSize = Math.min(6, radius * 0.4)
      overlayCtx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      overlayCtx.lineWidth = 1.5
      overlayCtx.beginPath()
      overlayCtx.moveTo(cursorPos.x - crossSize, cursorPos.y)
      overlayCtx.lineTo(cursorPos.x + crossSize, cursorPos.y)
      overlayCtx.moveTo(cursorPos.x, cursorPos.y - crossSize)
      overlayCtx.lineTo(cursorPos.x, cursorPos.y + crossSize)
      overlayCtx.stroke()
    }

    if (cropRect) {
      overlayCtx.fillStyle = 'rgba(0, 0, 0, 0.5)'
      overlayCtx.fillRect(0, 0, overlayCanvas.width, overlayCanvas.height)

      const x = Math.min(cropRect.startX, cropRect.endX)
      const y = Math.min(cropRect.startY, cropRect.endY)
      const w = Math.abs(cropRect.endX - cropRect.startX)
      const h = Math.abs(cropRect.endY - cropRect.startY)

      overlayCtx.clearRect(x, y, w, h)
      overlayCtx.strokeStyle = '#88C0D0'
      overlayCtx.lineWidth = 2
      overlayCtx.setLineDash([5, 5])
      overlayCtx.strokeRect(x, y, w, h)
      overlayCtx.setLineDash([])

      // Show 1:1 aspect ratio indicator
      if (w > 60 && h > 40) {
        overlayCtx.fillStyle = 'rgba(136, 192, 208, 0.9)'
        overlayCtx.font = '12px system-ui, sans-serif'
        overlayCtx.textAlign = 'center'
        overlayCtx.fillText('1:1', x + w / 2, y + h / 2 + 4)
      }
    }
  }, [isLoaded, cursorPos, brushSize, tool, isCropping, cropRect, historyIndex, maskVersion])

  useEffect(() => {
    renderMaskOverlay()
  }, [renderMaskOverlay])

  const getCanvasPoint = useCallback(
    (e: React.MouseEvent | React.TouchEvent): { x: number; y: number } | null => {
      const canvas = maskCanvasRef.current
      if (!canvas) return null

      const rect = canvas.getBoundingClientRect()
      let clientX: number, clientY: number

      if ('touches' in e) {
        if (e.touches.length === 0) return null
        clientX = e.touches[0].clientX
        clientY = e.touches[0].clientY
      } else {
        clientX = e.clientX
        clientY = e.clientY
      }

      const effectiveScale = baseScale * zoom
      const x = (clientX - rect.left) / effectiveScale
      const y = (clientY - rect.top) / effectiveScale

      return { x, y }
    },
    [baseScale, zoom]
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const delta = e.deltaY > 0 ? 0.9 : 1.1
      setZoom((z) => Math.min(Math.max(z * delta, 0.5), 5))
    }

    container.addEventListener('wheel', handleWheel, { passive: false })
    return () => container.removeEventListener('wheel', handleWheel)
  }, [])

  const draw = useCallback(
    (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const maskCanvas = maskCanvasRef.current
      if (!maskCanvas) return

      const ctx = maskCanvas.getContext('2d')
      if (!ctx) return

      ctx.strokeStyle = tool === 'brush' ? '#FFFFFF' : '#000000'
      ctx.lineWidth = brushSize
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(to.x, to.y)
      ctx.stroke()

      renderMaskOverlay()
    },
    [tool, brushSize, renderMaskOverlay]
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button === 1 || (e.button === 0 && e.altKey)) {
        e.preventDefault()
        setIsPanning(true)
        setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
        return
      }

      const point = getCanvasPoint(e)
      if (!point) return

      if (isCropping) {
        setCropRect({ startX: point.x, startY: point.y, endX: point.x, endY: point.y })
        return
      }

      setIsDrawing(true)
      setLastPoint(point)
      draw(point, point)
    },
    [getCanvasPoint, isCropping, draw, pan]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isPanning) {
        setPan({
          x: e.clientX - panStart.x,
          y: e.clientY - panStart.y,
        })
        return
      }

      const point = getCanvasPoint(e)
      if (!point) return

      setCursorPos(point)

      if (isCropping && cropRect) {
        // Constrain to 1:1 aspect ratio (square) since model input is 512x512
        const deltaX = point.x - cropRect.startX
        const deltaY = point.y - cropRect.startY
        const size = Math.max(Math.abs(deltaX), Math.abs(deltaY))
        const endX = cropRect.startX + (deltaX >= 0 ? size : -size)
        const endY = cropRect.startY + (deltaY >= 0 ? size : -size)
        setCropRect({ ...cropRect, endX, endY })
        return
      }

      if (!isDrawing || !lastPoint) return

      draw(lastPoint, point)
      setLastPoint(point)
    },
    [getCanvasPoint, isCropping, cropRect, isDrawing, lastPoint, draw, isPanning, panStart]
  )

  const handleMouseUp = useCallback(() => {
    if (isPanning) {
      setIsPanning(false)
      return
    }
    if (isCropping && cropRect) {
      const x = Math.min(cropRect.startX, cropRect.endX)
      const y = Math.min(cropRect.startY, cropRect.endY)
      const w = Math.abs(cropRect.endX - cropRect.startX)
      const h = Math.abs(cropRect.endY - cropRect.startY)

      if (w > 10 && h > 10) {
        const maskCanvas = maskCanvasRef.current
        if (maskCanvas) {
          const ctx = maskCanvas.getContext('2d')
          if (ctx) {
            ctx.fillStyle = '#000000'
            ctx.fillRect(0, 0, x, maskCanvas.height)
            ctx.fillRect(x + w, 0, maskCanvas.width - x - w, maskCanvas.height)
            ctx.fillRect(x, 0, w, y)
            ctx.fillRect(x, y + h, w, maskCanvas.height - y - h)
            saveToHistory()
          }
        }
      }

      setCropRect(null)
      onCropComplete()
      renderMaskOverlay()
      return
    }

    if (isDrawing) {
      saveToHistory()
    }

    setIsDrawing(false)
    setLastPoint(null)
  }, [isCropping, cropRect, isDrawing, saveToHistory, onCropComplete, renderMaskOverlay])

  const handleMouseLeave = useCallback(() => {
    setCursorPos(null)
    handleMouseUp()
  }, [handleMouseUp])

  useImperativeHandle(ref, () => ({
    getMaskBlob: async () => {
      const maskCanvas = maskCanvasRef.current
      if (!maskCanvas) throw new Error('Canvas not ready')

      return new Promise<Blob>((resolve, reject) => {
        maskCanvas.toBlob((blob) => {
          if (blob) resolve(blob)
          else reject(new Error('Failed to create blob'))
        }, 'image/png')
      })
    },

    undo: () => {
      if (historyIndex <= 0) return
      const newIndex = historyIndex - 1
      const maskCanvas = maskCanvasRef.current
      const ctx = maskCanvas?.getContext('2d')
      if (ctx && history[newIndex]) {
        ctx.putImageData(history[newIndex], 0, 0)
        setHistoryIndex(newIndex)
        renderMaskOverlay()
        onDirtyChange(newIndex > 0)
      }
    },

    redo: () => {
      if (historyIndex >= history.length - 1) return
      const newIndex = historyIndex + 1
      const maskCanvas = maskCanvasRef.current
      const ctx = maskCanvas?.getContext('2d')
      if (ctx && history[newIndex]) {
        ctx.putImageData(history[newIndex], 0, 0)
        setHistoryIndex(newIndex)
        renderMaskOverlay()
        onDirtyChange(true)
      }
    },

    clear: () => {
      const maskCanvas = maskCanvasRef.current
      const ctx = maskCanvas?.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, maskCanvas!.width, maskCanvas!.height)
        saveToHistory()
        renderMaskOverlay()
      }
    },

    reloadMask: loadImage,

    zoomIn: () => setZoom((z) => Math.min(z * 1.25, 5)),
    zoomOut: () => setZoom((z) => Math.max(z / 1.25, 0.5)),
    resetZoom: () => {
      setZoom(1)
      setPan({ x: 0, y: 0 })
    },
    getZoom: () => zoom,
  }))

  return (
    <div ref={containerRef} className={styles.canvasWrapper}>
      {!isLoaded && (
        <div style={{ color: 'var(--color-text-muted)' }}>Loading...</div>
      )}
      <div
        className={styles.canvasStack}
        style={{
          width: canvasSize.width * baseScale * zoom,
          height: canvasSize.height * baseScale * zoom,
          transform: `translate(${pan.x}px, ${pan.y}px)`,
          visibility: isLoaded ? 'visible' : 'hidden',
        }}
      >
        <canvas
          ref={imageCanvasRef}
          className={styles.imageCanvas}
        />
        <canvas
          ref={maskCanvasRef}
          className={styles.maskCanvas}
        />
        <canvas
          ref={overlayCanvasRef}
          className={styles.overlayCanvas}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          style={{ cursor: isPanning ? 'grabbing' : isCropping ? 'crosshair' : 'none' }}
        />
      </div>
    </div>
  )
})

export default MaskCanvas
