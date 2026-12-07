import { create } from 'zustand'
import type { Image } from '../api/client'

export type EditorTool = 'brush' | 'eraser'

interface MaskEditorState {
  isOpen: boolean
  image: Image | null
  tool: EditorTool
  brushSize: number
  isDirty: boolean
  isCropping: boolean

  openEditor: (image: Image) => void
  closeEditor: () => void
  setTool: (tool: EditorTool) => void
  setBrushSize: (size: number) => void
  setDirty: (dirty: boolean) => void
  setIsCropping: (cropping: boolean) => void
}

export const useMaskEditorStore = create<MaskEditorState>((set) => ({
  isOpen: false,
  image: null,
  tool: 'brush',
  brushSize: 30,
  isDirty: false,
  isCropping: false,

  openEditor: (image) =>
    set({
      isOpen: true,
      image,
      tool: 'brush',
      brushSize: 30,
      isDirty: false,
      isCropping: false,
    }),

  closeEditor: () =>
    set({
      isOpen: false,
      image: null,
      isDirty: false,
      isCropping: false,
    }),

  setTool: (tool) => set({ tool }),
  setBrushSize: (brushSize) => set({ brushSize }),
  setDirty: (isDirty) => set({ isDirty }),
  setIsCropping: (isCropping) => set({ isCropping }),
}))
