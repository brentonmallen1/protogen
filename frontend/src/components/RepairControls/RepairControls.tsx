import { useState, useEffect } from 'react'
import { ValidationResult, RepairConfig, meshesApi } from '../../api/client'
import { useConfigStore } from '../../stores/configStore'
import styles from './RepairControls.module.css'

interface RepairControlsProps {
  meshId: number
  validationResult: ValidationResult | null
  onRepairStarted: (jobId: number) => void
  isRepairing: boolean
}

function WrenchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  )
}

export default function RepairControls({
  meshId,
  validationResult,
  onRepairStarted,
  isRepairing,
}: RepairControlsProps) {
  const pymeshlabAvailable = useConfigStore((s) => s.pymeshlabAvailable)
  const fetchConfig = useConfigStore((s) => s.fetchConfig)

  const [config, setConfig] = useState<RepairConfig>({
    remove_non_manifold: false,
    fill_holes: false,
    fix_normals: false,
    isotropic_remesh: false,
    decimate: false,
    enforce_scale: false,
    voxel_remesh: false,
  })

  const [targetFaceCount, setTargetFaceCount] = useState<string>('')
  const [targetBboxMm, setTargetBboxMm] = useState<string>('')
  const [autoValidate, setAutoValidate] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    fetchConfig()
  }, [fetchConfig])

  useEffect(() => {
    if (validationResult?.checks) {
      const checks = validationResult.checks
      setConfig((prev) => ({
        ...prev,
        remove_non_manifold: checks.manifold?.status === 'fail',
        fill_holes: checks.watertight?.status === 'fail',
        fix_normals: checks.consistent_normals?.status !== 'pass',
      }))
    }
  }, [validationResult])

  const hasAnyOperation = Object.entries(config).some(
    ([key, value]) =>
      typeof value === 'boolean' &&
      value &&
      !['target_face_count', 'target_bbox_mm', 'target_edge_length', 'voxel_size'].includes(key)
  )

  const handleRepair = async () => {
    if (!hasAnyOperation || isRepairing || isSubmitting) return

    setIsSubmitting(true)
    try {
      const repairConfig: RepairConfig = { ...config }
      if (config.decimate && targetFaceCount) {
        repairConfig.target_face_count = parseInt(targetFaceCount, 10)
      }
      if (config.enforce_scale && targetBboxMm) {
        repairConfig.target_bbox_mm = parseFloat(targetBboxMm)
      }

      const response = await meshesApi.repair(meshId, repairConfig, autoValidate)
      onRepairStarted(response.data.id)
    } catch (error) {
      console.error('Failed to start repair:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const toggleOption = (key: keyof RepairConfig) => {
    setConfig((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <h3 className={styles.title}>
          <WrenchIcon />
          Repair Tools
        </h3>
      </div>

      <div className={styles.options}>
        <div className={styles.section}>
          <span className={styles.sectionLabel}>Topology Fixes</span>

          <label className={styles.option}>
            <input
              type="checkbox"
              checked={config.remove_non_manifold}
              onChange={() => toggleOption('remove_non_manifold')}
              disabled={isRepairing}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Remove non-manifold</span>
              <span className={styles.optionHint}>Remove broken faces and edges</span>
            </span>
          </label>

          <label className={styles.option}>
            <input
              type="checkbox"
              checked={config.fill_holes}
              onChange={() => toggleOption('fill_holes')}
              disabled={isRepairing}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Fill holes</span>
              <span className={styles.optionHint}>Close gaps in the mesh surface</span>
            </span>
          </label>

          <label className={styles.option}>
            <input
              type="checkbox"
              checked={config.fix_normals}
              onChange={() => toggleOption('fix_normals')}
              disabled={isRepairing}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Fix normals</span>
              <span className={styles.optionHint}>Ensure consistent face orientation</span>
            </span>
          </label>
        </div>

        <div className={styles.section}>
          <span className={styles.sectionLabel}>Optimization</span>

          <label className={`${styles.option} ${!pymeshlabAvailable ? styles.disabled : ''}`}>
            <input
              type="checkbox"
              checked={config.isotropic_remesh}
              onChange={() => toggleOption('isotropic_remesh')}
              disabled={isRepairing || !pymeshlabAvailable}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Isotropic remesh</span>
              <span className={styles.optionHint}>
                {pymeshlabAvailable
                  ? 'Create uniform triangle sizes'
                  : 'Requires pymeshlab (not available)'}
              </span>
            </span>
          </label>

          <label className={styles.option}>
            <input
              type="checkbox"
              checked={config.decimate}
              onChange={() => toggleOption('decimate')}
              disabled={isRepairing}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Decimate</span>
              <span className={styles.optionHint}>Reduce polygon count</span>
            </span>
          </label>

          {config.decimate && (
            <div className={styles.subOption}>
              <label className={styles.inputLabel}>
                Target face count
                <input
                  type="number"
                  value={targetFaceCount}
                  onChange={(e) => setTargetFaceCount(e.target.value)}
                  placeholder="e.g. 50000"
                  className={styles.input}
                  disabled={isRepairing}
                />
              </label>
            </div>
          )}

          <label className={styles.option}>
            <input
              type="checkbox"
              checked={config.enforce_scale}
              onChange={() => toggleOption('enforce_scale')}
              disabled={isRepairing}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Enforce scale</span>
              <span className={styles.optionHint}>Set maximum bounding dimension</span>
            </span>
          </label>

          {config.enforce_scale && (
            <div className={styles.subOption}>
              <label className={styles.inputLabel}>
                Max dimension (mm)
                <input
                  type="number"
                  value={targetBboxMm}
                  onChange={(e) => setTargetBboxMm(e.target.value)}
                  placeholder="e.g. 100"
                  className={styles.input}
                  disabled={isRepairing}
                />
              </label>
            </div>
          )}

          <label className={`${styles.option} ${styles.advanced} ${!pymeshlabAvailable ? styles.disabled : ''}`}>
            <input
              type="checkbox"
              checked={config.voxel_remesh}
              onChange={() => toggleOption('voxel_remesh')}
              disabled={isRepairing || !pymeshlabAvailable}
            />
            <span className={styles.optionText}>
              <span className={styles.optionLabel}>Voxel remesh</span>
              <span className={styles.optionHint}>
                {pymeshlabAvailable
                  ? 'Rebuild geometry (destructive)'
                  : 'Requires pymeshlab (not available)'}
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className={styles.footer}>
        <label className={styles.autoValidate}>
          <input
            type="checkbox"
            checked={autoValidate}
            onChange={(e) => setAutoValidate(e.target.checked)}
            disabled={isRepairing}
          />
          <span>Re-validate after repair</span>
        </label>

        <button
          onClick={handleRepair}
          className={styles.repairBtn}
          disabled={!hasAnyOperation || isRepairing || isSubmitting}
        >
          {isRepairing ? 'Repairing...' : 'Apply Repairs'}
        </button>
      </div>
    </div>
  )
}
