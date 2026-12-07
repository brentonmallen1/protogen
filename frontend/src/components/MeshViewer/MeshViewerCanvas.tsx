import { Suspense, useRef, useEffect, useMemo, useState, useImperativeHandle, forwardRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, useGLTF, Center, Html } from '@react-three/drei'
import * as THREE from 'three'
import { VertexNormalsHelper } from 'three/examples/jsm/helpers/VertexNormalsHelper.js'

export interface MeshStats {
  triangles: number
  vertices: number
}

export type Unit = 'mm' | 'in'

interface MeshModelProps {
  url: string
  wireframe: boolean
  showNormals: boolean
  onBoundsCalculated?: (bounds: THREE.Box3) => void
  onStatsCalculated?: (stats: MeshStats) => void
}

function MeshModel({ url, wireframe, showNormals, onBoundsCalculated, onStatsCalculated }: MeshModelProps) {
  const { scene } = useGLTF(url)
  const groupRef = useRef<THREE.Group>(null)
  const normalsHelperRef = useRef<THREE.Group | null>(null)
  const { scene: threeScene } = useThree()

  const clonedScene = useMemo(() => {
    const clone = scene.clone(true)
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = (child.material as THREE.Material).clone()
      }
    })
    return clone
  }, [scene])

  useEffect(() => {
    clonedScene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        const mat = child.material as THREE.MeshStandardMaterial
        mat.wireframe = wireframe
        mat.needsUpdate = true
      }
    })
  }, [clonedScene, wireframe])

  useEffect(() => {
    if (normalsHelperRef.current) {
      threeScene.remove(normalsHelperRef.current)
      normalsHelperRef.current = null
    }

    if (showNormals && groupRef.current) {
      const helpersGroup = new THREE.Group()
      groupRef.current.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          try {
            const geo = child.geometry
            if (!geo.attributes.normal) {
              geo.computeVertexNormals()
            }
            if (geo.attributes.normal && geo.attributes.position) {
              const helper = new VertexNormalsHelper(child, 0.02, 0x88c0d0)
              helpersGroup.add(helper)
            }
          } catch (e) {
            console.warn('Could not create normals helper for mesh:', e)
          }
        }
      })
      if (helpersGroup.children.length > 0) {
        threeScene.add(helpersGroup)
        normalsHelperRef.current = helpersGroup
      }
    }

    return () => {
      if (normalsHelperRef.current) {
        threeScene.remove(normalsHelperRef.current)
        normalsHelperRef.current = null
      }
    }
  }, [showNormals, threeScene, clonedScene])

  useEffect(() => {
    if (groupRef.current) {
      if (onBoundsCalculated) {
        const box = new THREE.Box3().setFromObject(groupRef.current)
        onBoundsCalculated(box)
      }

      if (onStatsCalculated) {
        let triangles = 0
        let vertices = 0
        groupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh && child.geometry) {
            const geo = child.geometry
            if (geo.index) {
              triangles += geo.index.count / 3
            } else if (geo.attributes.position) {
              triangles += geo.attributes.position.count / 3
            }
            if (geo.attributes.position) {
              vertices += geo.attributes.position.count
            }
          }
        })
        onStatsCalculated({ triangles: Math.round(triangles), vertices })
      }
    }
  }, [clonedScene, onBoundsCalculated, onStatsCalculated])

  return (
    <group ref={groupRef}>
      <primitive object={clonedScene} />
    </group>
  )
}

interface BoundingBoxHelperProps {
  bounds: THREE.Box3
  unit: Unit
}

function BoundingBoxHelper({ bounds, unit }: BoundingBoxHelperProps) {
  const size = useMemo(() => {
    const s = new THREE.Vector3()
    bounds.getSize(s)
    return s
  }, [bounds])

  const center = useMemo(() => {
    const c = new THREE.Vector3()
    bounds.getCenter(c)
    return c
  }, [bounds])

  const formatDim = (val: number) => {
    if (unit === 'mm') {
      const mm = val * 1000
      if (mm >= 100) return `${mm.toFixed(0)}mm`
      if (mm >= 10) return `${mm.toFixed(1)}mm`
      return `${mm.toFixed(2)}mm`
    } else {
      const inches = val * 39.3701
      if (inches >= 10) return `${inches.toFixed(1)}″`
      return `${inches.toFixed(2)}″`
    }
  }

  return (
    <group>
      <box3Helper args={[bounds, new THREE.Color(0x88c0d0)]} />

      <Html
        position={[center.x, bounds.min.y - 0.02, center.z]}
        center
        style={{ pointerEvents: 'none' }}
        zIndexRange={[1, 10]}
      >
        <div style={{
          background: 'rgba(46, 52, 64, 0.9)',
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: '10px',
          fontFamily: 'Space Grotesk, sans-serif',
          fontWeight: 500,
          color: '#88C0D0',
          whiteSpace: 'nowrap',
        }}>
          X: {formatDim(size.x)}
        </div>
      </Html>

      <Html
        position={[bounds.min.x - 0.02, center.y, center.z]}
        center
        style={{ pointerEvents: 'none' }}
        zIndexRange={[1, 10]}
      >
        <div style={{
          background: 'rgba(46, 52, 64, 0.9)',
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: '10px',
          fontFamily: 'Space Grotesk, sans-serif',
          fontWeight: 500,
          color: '#A3BE8C',
          whiteSpace: 'nowrap',
        }}>
          Y: {formatDim(size.y)}
        </div>
      </Html>

      <Html
        position={[center.x, center.y, bounds.max.z + 0.02]}
        center
        style={{ pointerEvents: 'none' }}
        zIndexRange={[1, 10]}
      >
        <div style={{
          background: 'rgba(46, 52, 64, 0.9)',
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: '10px',
          fontFamily: 'Space Grotesk, sans-serif',
          fontWeight: 500,
          color: '#EBCB8B',
          whiteSpace: 'nowrap',
        }}>
          Z: {formatDim(size.z)}
        </div>
      </Html>
    </group>
  )
}

function Loader() {
  return (
    <Html center>
      <div style={{
        color: '#88C0D0',
        fontFamily: 'Space Grotesk, sans-serif',
        fontSize: '14px',
      }}>
        Loading mesh...
      </div>
    </Html>
  )
}

function AxesIndicator() {
  const axisLength = 0.8
  const coneHeight = 0.08
  const coneRadius = 0.015
  const lineRadius = 0.002

  return (
    <group>
      {/* X Axis - Red */}
      <mesh position={[axisLength / 2, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[lineRadius, lineRadius, axisLength, 8]} />
        <meshBasicMaterial color={0xBF616A} />
      </mesh>
      <mesh position={[axisLength + coneHeight / 2, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[coneRadius, coneHeight, 12]} />
        <meshBasicMaterial color={0xBF616A} />
      </mesh>
      <Html position={[axisLength + coneHeight + 0.04, 0, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[1, 10]}>
        <span style={{ color: '#BF616A', fontSize: '11px', fontWeight: 700 }}>X</span>
      </Html>

      {/* Y Axis - Green */}
      <mesh position={[0, axisLength / 2, 0]}>
        <cylinderGeometry args={[lineRadius, lineRadius, axisLength, 8]} />
        <meshBasicMaterial color={0xA3BE8C} />
      </mesh>
      <mesh position={[0, axisLength + coneHeight / 2, 0]}>
        <coneGeometry args={[coneRadius, coneHeight, 12]} />
        <meshBasicMaterial color={0xA3BE8C} />
      </mesh>
      <Html position={[0, axisLength + coneHeight + 0.04, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[1, 10]}>
        <span style={{ color: '#A3BE8C', fontSize: '11px', fontWeight: 700 }}>Y</span>
      </Html>

      {/* Z Axis - Blue */}
      <mesh position={[0, 0, axisLength / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[lineRadius, lineRadius, axisLength, 8]} />
        <meshBasicMaterial color={0x5E81AC} />
      </mesh>
      <mesh position={[0, 0, axisLength + coneHeight / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[coneRadius, coneHeight, 12]} />
        <meshBasicMaterial color={0x5E81AC} />
      </mesh>
      <Html position={[0, 0, axisLength + coneHeight + 0.04]} style={{ pointerEvents: 'none' }} zIndexRange={[1, 10]}>
        <span style={{ color: '#5E81AC', fontSize: '11px', fontWeight: 700 }}>Z</span>
      </Html>
    </group>
  )
}

export interface MeshViewerCanvasHandle {
  resetCamera: () => void
}

interface MeshViewerCanvasProps {
  blobUrl: string
  wireframe: boolean
  showNormals: boolean
  showBoundingBox: boolean
  showAxes: boolean
  unit: Unit
  onBoundsChange?: (bounds: THREE.Box3 | null) => void
  onStatsChange?: (stats: MeshStats | null) => void
}

export const MeshViewerCanvas = forwardRef<MeshViewerCanvasHandle, MeshViewerCanvasProps>(
  function MeshViewerCanvas({ blobUrl, wireframe, showNormals, showBoundingBox, showAxes, unit, onBoundsChange, onStatsChange }, ref) {
    const controlsRef = useRef<any>(null)
    const [bounds, setBounds] = useState<THREE.Box3 | null>(null)

    const handleBoundsCalculated = (newBounds: THREE.Box3) => {
      setBounds(newBounds)
      onBoundsChange?.(newBounds)
    }

    const handleStatsCalculated = (stats: MeshStats) => {
      onStatsChange?.(stats)
    }

    useImperativeHandle(ref, () => ({
      resetCamera: () => {
        if (controlsRef.current) {
          controlsRef.current.reset()
        }
      },
    }))

    return (
      <Canvas
        camera={{ position: [0, 0.5, 2], fov: 45 }}
        style={{ background: '#242933' }}
        gl={{ antialias: true }}
      >
        <ambientLight intensity={0.4} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} />
        <directionalLight position={[-3, 3, -3]} intensity={0.3} />

        <Suspense fallback={<Loader />}>
          <Center>
            <MeshModel
              url={blobUrl}
              wireframe={wireframe}
              showNormals={showNormals}
              onBoundsCalculated={handleBoundsCalculated}
              onStatsCalculated={handleStatsCalculated}
            />
          </Center>
        </Suspense>

        {showBoundingBox && bounds && <BoundingBoxHelper bounds={bounds} unit={unit} />}

        {showAxes && <AxesIndicator />}

        <OrbitControls
          ref={controlsRef}
          enablePan
          enableZoom
          enableRotate
          minDistance={0.3}
          maxDistance={10}
          panSpeed={0.5}
          rotateSpeed={0.5}
        />
      </Canvas>
    )
  }
)
