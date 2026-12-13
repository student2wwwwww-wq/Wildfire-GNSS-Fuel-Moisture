// Interactive Santa Barbara County 2.5D topographic gameplay map.
// Supports smooth pan, wheel & pinch zoom, reset camera, fullscreen, coordinate HUD,
// drag-and-drop vehicle placement, tap-to-deploy, keyboard focus, and 10 environmental layers.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Compass,
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type {
  DropValidation,
  GameState,
  MapLayerId,
  RoadNode,
} from '../models/types.ts'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scenarios/santaBarbaraMap.ts'
import { regionWorldToGeo } from '../engine/RegionGenerator.ts'
import { CoverageRenderer } from '../rendering/CoverageRenderer.tsx'
import { MAP_LAYERS } from '../rendering/layerConfig.ts'
import { TerrainRenderer } from '../rendering/TerrainRenderer.tsx'
import { MapVehicleMarker } from '../rendering/VehicleRenderer.tsx'

export interface DragVehiclePayload {
  vehicleId: string
  clientX: number
  clientY: number
}

interface GameMapProps {
  state: GameState
  activeLayer: MapLayerId
  onChangeLayer: (layer: MapLayerId) => void
  fieldDispatchMode: boolean
  onToggleFieldMode: () => void
  draggingVehicleId: string | null
  dragValidation: DropValidation | null
  dragWorldPos: { x: number; y: number } | null
  onSelectVehicle: (vehicleId: string) => void
  onSelectNode: (nodeId: string) => void
  onDeployAtNode: (nodeId: string) => void
  onSelectCell: (cellIndex: number) => void
  onDismissOnboarding: () => void
  showOnboarding: boolean
  onDismissImpact: () => void
  showImpact: boolean
  svgRef: React.RefObject<SVGSVGElement | null>
}

interface Camera {
  x: number
  y: number
  zoom: number
}

const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 }

const ONBOARDING_STEPS = [
  {
    title: 'Step 1 · Choose your first vehicle',
    body: 'Drag a RAW_OBSERVABLES car from the right panel onto any highlighted blind-spot lot — or simply tap a parking pin.',
  },
  {
    title: 'Step 2 · Park near an unmonitored chaparral ridge',
    body: 'Hatched grey cells are unobserved blind spots. Placing cars on ridge overlooks reveals hidden moisture conditions.',
  },
  {
    title: 'Step 3 · Watch 15-second GNSS epochs accumulate',
    body: 'Vehicles drive along the road network and collect calibrated C/N0 attenuation epochs. Deploy additional cars simultaneously!',
  },
  {
    title: 'Step 4 · Compare what the network learned',
    body: 'Switch layers below (Moisture, Uncertainty, Car Impact) to inspect where your fleet revealed dry pockets.',
  },
  {
    title: 'Step 5 · Send a field team to investigate',
    body: 'Click "Send Field Team" and tap an orange priority diamond to verify ground-truth chaparral moisture.',
  },
]

export function GameMap({
  state,
  activeLayer,
  onChangeLayer,
  fieldDispatchMode,
  onToggleFieldMode,
  draggingVehicleId,
  dragValidation,
  dragWorldPos,
  onSelectVehicle,
  onSelectNode,
  onDeployAtNode,
  onSelectCell,
  onDismissOnboarding,
  showOnboarding,
  onDismissImpact,
  showImpact,
  svgRef,
}: GameMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA)
  const [showAllLayers, setShowAllLayers] = useState(false)
  const [showCoords, setShowCoords] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [cursorGeo, setCursorGeo] = useState<{ lat: number; lon: number } | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)

  // Pan & pinch-zoom pointer tracking
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const panStartRef = useRef<{ x: number; y: number; camX: number; camY: number; moved: boolean } | null>(null)
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null)

  const clampCamera = useCallback((next: Camera): Camera => {
    const zoom = Math.max(0.95, Math.min(3.2, next.zoom))
    const viewW = WORLD_WIDTH / zoom
    const viewH = WORLD_HEIGHT / zoom
    const maxX = Math.max(0, WORLD_WIDTH - viewW)
    const maxY = Math.max(0, WORLD_HEIGHT - viewH)
    return {
      zoom,
      x: Math.max(-40, Math.min(maxX + 40, next.x)),
      y: Math.max(-30, Math.min(maxY + 30, next.y)),
    }
  }, [])

  const zoomBy = useCallback(
    (factor: number) => {
      setCamera((prev) => {
        const nextZoom = Math.max(0.95, Math.min(3.2, prev.zoom * factor))
        const oldW = WORLD_WIDTH / prev.zoom
        const oldH = WORLD_HEIGHT / prev.zoom
        const newW = WORLD_WIDTH / nextZoom
        const newH = WORLD_HEIGHT / nextZoom
        return clampCamera({
          zoom: nextZoom,
          x: prev.x + (oldW - newW) / 2,
          y: prev.y + (oldH - newH) / 2,
        })
      })
    },
    [clampCamera],
  )

  const resetCamera = useCallback(() => setCamera(DEFAULT_CAMERA), [])

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {})
    } else {
      void document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Mouse wheel zoom
  const handleWheel = useCallback(
    (e: React.WheelEvent<SVGSVGElement>) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.16 : 0.86
      zoomBy(factor)
    },
    [zoomBy],
  )

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const svg = svgRef.current
      if (!svg) return null
      const ctm = svg.getScreenCTM()
      if (!ctm) return null
      const pt = svg.createSVGPoint()
      pt.x = clientX
      pt.y = clientY
      const world = pt.matrixTransform(ctm.inverse())
      return { x: world.x, y: world.y }
    },
    [svgRef],
  )

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingVehicleId) return
    // Don't start map pan when clicking an interactive map node or vehicle button
    if ((e.target as Element).closest('[data-interactive="true"]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointersRef.current.size === 1) {
      panStartRef.current = { x: e.clientX, y: e.clientY, camX: camera.x, camY: camera.y, moved: false }
      pinchStartRef.current = null
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values())
      pinchStartRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        zoom: camera.zoom,
      }
      panStartRef.current = null
    }
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (showCoords) {
      const w = clientToWorld(e.clientX, e.clientY)
      if (w && w.x >= 0 && w.x <= WORLD_WIDTH && w.y >= 0 && w.y <= WORLD_HEIGHT) {
        setCursorGeo(regionWorldToGeo(state.region, w.x, w.y))
      }
    }
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const ratio = dist / Math.max(20, pinchStartRef.current.dist)
      setCamera((prev) =>
        clampCamera({
          ...prev,
          zoom: pinchStartRef.current!.zoom * ratio,
        }),
      )
      return
    }

    if (panStartRef.current && svgRef.current) {
      const dxPx = e.clientX - panStartRef.current.x
      const dyPx = e.clientY - panStartRef.current.y
      if (Math.hypot(dxPx, dyPx) > 4) panStartRef.current.moved = true
      const rect = svgRef.current.getBoundingClientRect()
      const viewW = WORLD_WIDTH / camera.zoom
      const viewH = WORLD_HEIGHT / camera.zoom
      const dxWorld = (dxPx / Math.max(1, rect.width)) * viewW
      const dyWorld = (dyPx / Math.max(1, rect.height)) * viewH
      setCamera(
        clampCamera({
          zoom: camera.zoom,
          x: panStartRef.current.camX - dxWorld,
          y: panStartRef.current.camY - dyWorld,
        }),
      )
    }
  }

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2) pinchStartRef.current = null
    if (pointersRef.current.size === 0) panStartRef.current = null
  }

  const viewBox = `${camera.x.toFixed(1)} ${camera.y.toFixed(1)} ${(WORLD_WIDTH / camera.zoom).toFixed(1)} ${(WORLD_HEIGHT / camera.zoom).toFixed(1)}`

  const nodesById = useMemo(() => new Map(state.nodes.map((n) => [n.id, n])), [state.nodes])
  const activeLayerSpec = useMemo(
    () => MAP_LAYERS.find((l) => l.id === activeLayer) ?? MAP_LAYERS[0],
    [activeLayer],
  )
  const visibleLayers = useMemo(
    () => (showAllLayers ? MAP_LAYERS : MAP_LAYERS.filter((l) => !l.advanced)),
    [showAllLayers],
  )

  const selectedVehicle = state.vehicles.find((v) => v.id === state.selectedVehicleId) ?? null
  const currentOnboarding = ONBOARDING_STEPS[Math.min(state.onboardingStep, ONBOARDING_STEPS.length - 1)]

  const renderNodePin = (node: RoadNode) => {
    if (node.kind === 'depot') {
      return (
        <g key={node.id} transform={`translate(${node.x} ${node.y})`} pointerEvents="none">
          <rect x="-15" y="-11" width="30" height="22" rx="6" fill="#123B32" stroke="#F6F3EB" strokeWidth="2" />
          <text y="3" textAnchor="middle" fill="#8EE5B6" fontSize="8" fontWeight="800" fontFamily="ui-monospace, monospace">
            HUB
          </text>
        </g>
      )
    }

    const cell = state.cells[node.cellRow * state.gridCols + node.cellCol]
    const visits = state.sessionsHistory.filter((s) => s.nodeId === node.id && s.validEpochs > 0).length
    const isDropTarget = dragValidation?.nodeId === node.id
    const isSelected = state.selectedNodeId === node.id || hoveredNodeId === node.id
    const blockedForSelected =
      node.closed ||
      Boolean(
        selectedVehicle &&
          ((node.roughAccess && !selectedVehicle.spec.canAccessRoughTrailhead) ||
            selectedVehicle.spec.capability === 'UNSUPPORTED'),
      )

    const pinFill = node.closed
      ? '#991B1B'
      : visits > 0
        ? '#123B32'
        : cell && !cell.observed
          ? '#142B2B'
          : '#2B6E5C'

    return (
      <g
        key={node.id}
        data-interactive="true"
        transform={`translate(${node.x} ${node.y})`}
        style={{ cursor: fieldDispatchMode ? 'crosshair' : 'pointer' }}
        role="button"
        tabIndex={0}
        aria-label={`${node.name}${node.closed ? ' (Closed Road)' : node.roughAccess ? ' (4x4 Trailhead)' : ''}`}
        onMouseEnter={() => setHoveredNodeId(node.id)}
        onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
        onClick={(e) => {
          e.stopPropagation()
          if (fieldDispatchMode) {
            onSelectCell(cell.index)
            return
          }
          onSelectNode(node.id)
          if (selectedVehicle) {
            onDeployAtNode(node.id)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            if (fieldDispatchMode) onSelectCell(cell.index)
            else if (selectedVehicle) onDeployAtNode(node.id)
            else onSelectNode(node.id)
          }
        }}
      >
        {/* Candidate parking zone ring */}
        {!node.closed && (
          <circle
            r={isDropTarget ? 28 : isSelected ? 22 : 16}
            fill={isDropTarget ? (dragValidation?.valid ? '#4CAF78' : '#DC2626') : '#F6F3EB'}
            fillOpacity={isDropTarget ? 0.28 : isSelected ? 0.22 : 0.12}
            stroke={isDropTarget ? (dragValidation?.valid ? '#4CAF78' : '#DC2626') : isSelected ? '#FF703D' : '#142B2B'}
            strokeOpacity={isDropTarget || isSelected ? 0.95 : 0.3}
            strokeWidth={isDropTarget || isSelected ? 2.2 : 1}
            strokeDasharray={isDropTarget ? undefined : '3 3'}
          />
        )}

        {/* Main pin marker */}
        <circle
          r="11"
          fill={pinFill}
          stroke={isSelected ? '#FF703D' : '#F6F3EB'}
          strokeWidth={isSelected ? 2.6 : 2}
        />

        {node.closed ? (
          <g stroke="#FEE2E2" strokeWidth="2.2">
            <line x1="-4" y1="-4" x2="4" y2="4" />
            <line x1="4" y1="-4" x2="-4" y2="4" />
          </g>
        ) : (
          <text
            y="3.5"
            textAnchor="middle"
            fill={blockedForSelected ? '#FCA5A5' : '#F6F3EB'}
            fontSize="9"
            fontWeight="800"
            fontFamily="ui-monospace, monospace"
          >
            {node.roughAccess ? '4×4' : visits > 0 ? '✓' : 'P'}
          </text>
        )}

        {/* Compact location label */}
        <g transform="translate(0 20)" pointerEvents="none">
          <rect
            x={-Math.max(36, node.name.length * 3.1)}
            y="-7"
            width={Math.max(72, node.name.length * 6.2)}
            height="14"
            rx="4"
            fill={isSelected ? '#123B32' : 'rgba(20, 43, 43, 0.82)'}
          />
          <text
            y="2.5"
            textAnchor="middle"
            fill={node.closed ? '#FCA5A5' : '#F6F3EB'}
            fontSize="8.5"
            fontWeight="650"
          >
            {node.name}
          </text>
        </g>
      </g>
    )
  }

  return (
    <div ref={containerRef} className="fw-map-stage">
      {/* Live Drag Validation Floating Banner */}
      {draggingVehicleId && dragValidation && (
        <div className={`fw-drop-banner ${dragValidation.valid ? 'valid' : 'invalid'}`} role="status">
          {dragValidation.valid ? (
            <>
              {dragValidation.reason}{' '}
              {dragValidation.estimatedNewAreaKm2 > 0
                ? `· Est. +${dragValidation.estimatedNewAreaKm2.toFixed(1)} km²`
                : ''}
            </>
          ) : (
            dragValidation.reason
          )}
        </div>
      )}

      {/* Top-Left Contextual Guidance + Top-Right Camera/Field Controls */}
      <div className="fw-map-header-overlay">
        {showOnboarding && state.phase === 'active' ? (
          <div className="fw-onboarding-card">
            <div className="fw-onboarding-eyebrow">
              <span>
                {state.scenario.title} · Seed #{state.seed}
              </span>
              <button
                type="button"
                aria-label="Dismiss guide"
                onClick={onDismissOnboarding}
                style={{ background: 'none', border: 0, color: '#9ec0b7', cursor: 'pointer', padding: 0 }}
              >
                <X size={13} />
              </button>
            </div>
            <strong>{currentOnboarding.title}</strong>
            <p>{currentOnboarding.body}</p>
          </div>
        ) : (
          <div className="fw-coords-pill" style={{ pointerEvents: 'auto' }}>
            {state.scenario.title} · {state.region.landformLabel} · Seed #{state.seed}
          </div>
        )}

        <div className="fw-map-tools">
          <div className="fw-tool-row">
            <button
              type="button"
              className={`fw-map-btn ${fieldDispatchMode ? 'field-active' : ''}`}
              onClick={onToggleFieldMode}
              disabled={state.fieldTeamsRemaining <= 0 || state.phase !== 'active'}
              title="Toggle Field Verification Team dispatch mode (Shortcut: F)"
              style={{ whiteSpace: 'nowrap' }}
            >
              <Target size={14} />
              <span>
                {fieldDispatchMode ? 'Tap cell' : `Field (${state.fieldTeamsRemaining})`}
              </span>
            </button>
            <button type="button" className="fw-map-btn" onClick={() => zoomBy(1.22)} title="Zoom in" aria-label="Zoom in">
              <ZoomIn size={14} />
            </button>
            <button type="button" className="fw-map-btn" onClick={() => zoomBy(0.82)} title="Zoom out" aria-label="Zoom out">
              <ZoomOut size={14} />
            </button>
            <button type="button" className="fw-map-btn" onClick={resetCamera} title="Reset camera (R)" aria-label="Reset camera">
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className={`fw-map-btn ${showCoords ? 'active' : ''}`}
              onClick={() => setShowCoords((v) => !v)}
              title="Toggle geographic coordinates"
              aria-label="Toggle coordinates"
            >
              <Compass size={14} />
            </button>
            <button
              type="button"
              className="fw-map-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen gameplay'}
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>

          {showCoords && cursorGeo && (
            <div className="fw-coords-pill">
              <Crosshair size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              {cursorGeo.lat.toFixed(4)}°N, {Math.abs(cursorGeo.lon).toFixed(4)}°W · {state.region.name}, {state.region.stateCode}
            </div>
          )}
        </div>
      </div>

      {/* Interactive SVG Map World */}
      <svg
        ref={svgRef}
        className="fw-map-svg"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid slice"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="application"
        aria-label="Santa Barbara County simulated GNSS vehicle monitoring map"
      >
        {/* 1. Dynamic 2.5D Regional Topographic Base */}
        <TerrainRenderer region={state.region} nodes={state.nodes} edges={state.edges} />

        {/* 2. Active Environmental Data Layer + Stations + Field Flags */}
        <CoverageRenderer
          cells={state.cells}
          stations={state.stations}
          fireZones={state.fireZones}
          inspections={state.inspections}
          activeLayer={activeLayer}
          selectedCellIndex={state.inspectedCellIndex}
          fieldDispatchMode={fieldDispatchMode}
          onSelectCell={onSelectCell}
        />

        {/* 3. Active Vehicle Road Routes (visible while driving) */}
        <g pointerEvents="none">
          {state.vehicles
            .filter((v) => v.status === 'traveling' && v.routeNodes.length >= 2)
            .map((v) => {
              const pts = v.routeNodes
                .map((id) => nodesById.get(id))
                .filter((n): n is RoadNode => Boolean(n))
                .map((n) => `${n.x},${n.y}`)
                .join(' ')
              return (
                <polyline
                  key={`route_${v.id}`}
                  points={pts}
                  fill="none"
                  stroke={v.spec.bodyColor}
                  strokeWidth="4"
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                  opacity="0.88"
                />
              )
            })}
        </g>

        {/* 4. Interactive Parking Nodes & Trailheads */}
        <g className="parking-nodes-layer">{state.nodes.map(renderNodePin)}</g>

        {/* 5. Drag Target Preview Ring in World Space */}
        {draggingVehicleId && dragWorldPos && (
          <g transform={`translate(${dragWorldPos.x} ${dragWorldPos.y})`} pointerEvents="none">
            <circle
              r={dragValidation?.valid ? 56 : 20}
              fill={dragValidation?.valid ? '#4CAF78' : '#DC2626'}
              fillOpacity="0.18"
              stroke={dragValidation?.valid ? '#123B32' : '#DC2626'}
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
          </g>
        )}

        {/* 6. All Active Vehicles Simultaneously Visible on the Map */}
        <g className="vehicles-layer" data-interactive="true">
          {state.vehicles.map((v) => (
            <MapVehicleMarker
              key={v.id}
              vehicle={v}
              selected={v.id === state.selectedVehicleId}
              onSelect={onSelectVehicle}
            />
          ))}
        </g>
      </svg>

      {/* Bottom Floating Layer Dock + Live Impact Notification */}
      <div className="fw-map-footer-overlay">
        <div className="fw-layer-dock">
          <div className="fw-layer-pills">
            {visibleLayers.map((layer) => (
              <button
                key={layer.id}
                type="button"
                className={`fw-layer-pill ${activeLayer === layer.id ? 'active' : ''}`}
                onClick={() => onChangeLayer(layer.id)}
                title={layer.description}
              >
                {layer.shortLabel}
              </button>
            ))}
            <button
              type="button"
              className="fw-layer-pill"
              onClick={() => setShowAllLayers((v) => !v)}
              title="Toggle advanced scientific map layers"
            >
              <Layers size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              {showAllLayers ? 'Compact' : 'All 10 Layers'}
            </button>
          </div>
          <div className="fw-legend-strip">
            <strong style={{ color: '#123B32' }}>{activeLayerSpec.label}</strong>
            <span>({activeLayerSpec.unit})</span>
            {activeLayerSpec.stops.map((s) => (
              <span key={s.label} className="fw-legend-stop">
                <i className="fw-legend-swatch" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>

        {showImpact && state.lastImpact && (
          <div className="fw-impact-toast" role="status" aria-live="polite">
            <h4>
              <span>Network Impact Update</span>
              <button
                type="button"
                aria-label="Close impact notification"
                onClick={onDismissImpact}
                style={{ background: 'none', border: 0, color: '#9ec0b7', cursor: 'pointer', padding: 0 }}
              >
                <X size={13} />
              </button>
            </h4>
            <ul>
              {state.lastImpact.summaryLines.slice(0, 4).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
