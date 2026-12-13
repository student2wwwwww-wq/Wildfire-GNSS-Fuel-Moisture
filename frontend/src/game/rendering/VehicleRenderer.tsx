// Original top-down SVG vehicle sprites and live GNSS telemetry rings.
// Six distinct fictional brands (no copyrighted manufacturer logos, no emoji placeholders).

import type { VehicleArchetypeId, VehicleState } from '../models/types.ts'
import { expectedEpochsForDuration } from '../engine/ObservationEngine.ts'

interface VehicleSpriteProps {
  archetype: VehicleArchetypeId
  bodyColor: string
  accentColor: string
  size?: number
}

/** Crisp top-down vector sprite oriented facing right (+X, 0 deg). */
export function VehicleTopDownSprite({
  archetype,
  bodyColor,
  accentColor,
  size = 44,
}: VehicleSpriteProps) {
  const h = Math.round(size * 0.56)
  return (
    <svg width={size} height={h} viewBox="0 0 64 36" aria-hidden="true" style={{ overflow: 'visible' }}>
      {/* Soft ground shadow */}
      <ellipse cx="32" cy="21" rx="28" ry="13.5" fill="#142B2B" opacity="0.28" />

      {/* Wheels */}
      {[14, 48].map((wx) => (
        <g key={wx}>
          <rect x={wx - 5} y="2.5" width="10" height="4" rx="1.5" fill="#142B2B" />
          <rect x={wx - 5} y="29.5" width="10" height="4" rx="1.5" fill="#142B2B" />
        </g>
      ))}

      {archetype === 'canyon_pickup' && (
        <g>
          {/* Truck chassis & bed */}
          <rect x="4" y="5.5" width="56" height="25" rx="5.5" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          {/* Cargo bed */}
          <rect x="7" y="8.5" width="21" height="19" rx="2" fill="#1D3332" stroke={accentColor} strokeWidth="1" />
          <line x1="12" y1="8.5" x2="12" y2="27.5" stroke="#365350" strokeWidth="1" />
          <line x1="18" y1="8.5" x2="18" y2="27.5" stroke="#365350" strokeWidth="1" />
          <line x1="24" y1="8.5" x2="24" y2="27.5" stroke="#365350" strokeWidth="1" />
          {/* Crew cab & windshield */}
          <rect x="30" y="8" width="16" height="20" rx="3" fill={accentColor} stroke="#142B2B" strokeWidth="1.1" />
          <path d="M 44 8.5 L 51 10.5 L 51 25.5 L 44 27.5 Z" fill="#1E3F47" />
          {/* Roof cab-bar RHCP helical antenna pod */}
          <circle cx="37" cy="18" r="3.4" fill="#F6F3EB" stroke="#123B32" strokeWidth="1.4" />
          <circle cx="37" cy="18" r="1.3" fill="#FF703D" />
        </g>
      )}

      {archetype === 'boreal_suv' && (
        <g>
          <rect x="5" y="5" width="54" height="26" rx="7" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          {/* Rear glass & front windshield */}
          <path d="M 11 9 L 17 8.5 L 17 27.5 L 11 27 Z" fill="#1E3F47" />
          <path d="M 43 8.5 L 51 10.5 L 51 25.5 L 43 27.5 Z" fill="#1E3F47" />
          {/* Roof & rack rails */}
          <rect x="17" y="8.5" width="26" height="19" rx="3" fill={accentColor} opacity="0.88" />
          <line x1="18" y1="11" x2="42" y2="11" stroke="#142B2B" strokeWidth="1.5" />
          <line x1="18" y1="25" x2="42" y2="25" stroke="#142B2B" strokeWidth="1.5" />
          {/* Helical roof antenna */}
          <circle cx="30" cy="18" r="3.4" fill="#F6F3EB" stroke="#123B32" strokeWidth="1.4" />
          <circle cx="30" cy="18" r="1.4" fill="#4CAF78" />
        </g>
      )}

      {archetype === 'aurora_sedan' && (
        <g>
          <rect x="5" y="6" width="54" height="24" rx="9" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          {/* Panoramic glass canopy */}
          <path d="M 14 10 Q 32 7 49 10.5 L 49 25.5 Q 32 29 14 26 Z" fill="#1E3F47" />
          <rect x="23" y="10" width="17" height="16" rx="3" fill={accentColor} opacity="0.6" />
          {/* Roof patch antenna */}
          <circle cx="30" cy="18" r="2.8" fill="#F6F3EB" stroke="#123B32" strokeWidth="1.2" />
        </g>
      )}

      {archetype === 'drift_ev' && (
        <g>
          <rect x="8" y="6.5" width="48" height="23" rx="9.5" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          <path d="M 14 10 L 47 10.5 L 47 25.5 L 14 26 Z" fill="#1E3F47" />
          <rect x="18" y="10.5" width="21" height="15" rx="4" fill={accentColor} opacity="0.85" />
          {/* Shark-fin antenna */}
          <path d="M 22 18 L 28 15.5 L 28 20.5 Z" fill="#123B32" />
          <circle cx="32" cy="18" r="2.2" fill="#4CAF78" />
        </g>
      )}

      {archetype === 'evergreen_van' && (
        <g>
          <rect x="4" y="4.5" width="56" height="27" rx="4.5" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          <rect x="8" y="8" width="37" height="20" rx="2" fill={accentColor} opacity="0.72" />
          <path d="M 46 7.5 L 54 9.5 L 54 26.5 L 46 28.5 Z" fill="#1E3F47" />
          {/* PVT-only nav dot */}
          <rect x="20" y="14" width="12" height="8" rx="2" fill="#142B2B" />
          <text x="26" y="20" textAnchor="middle" fill="#FDE68A" fontSize="5.5" fontWeight="800">PVT</text>
        </g>
      )}

      {archetype === 'foothill_compact' && (
        <g>
          <rect x="10" y="7" width="44" height="22" rx="8" fill={bodyColor} stroke="#142B2B" strokeWidth="1.8" />
          <path d="M 16 10.5 L 45 11 L 45 25 L 16 25.5 Z" fill="#1E3F47" />
          <rect x="21" y="11" width="16" height="14" rx="3" fill={accentColor} opacity="0.7" />
          <line x1="25" y1="14" x2="33" y2="22" stroke="#991B1B" strokeWidth="2" />
          <line x1="33" y1="14" x2="25" y2="22" stroke="#991B1B" strokeWidth="2" />
        </g>
      )}

      {/* Headlights */}
      <rect x="57" y="8.5" width="3" height="5" rx="1" fill="#FFF9D6" />
      <rect x="57" y="22.5" width="3" height="5" rx="1" fill="#FFF9D6" />
    </svg>
  )
}

interface MapVehicleProps {
  vehicle: VehicleState
  selected: boolean
  onSelect: (vehicleId: string) => void
}

/** Renders an active vehicle directly inside the SVG map world with progress ring & GNSS pulses. */
export function MapVehicleMarker({ vehicle, selected, onSelect }: MapVehicleProps) {
  const isSampling = vehicle.status === 'sampling'
  const isTraveling = vehicle.status === 'traveling'
  const isCompleted = vehicle.status === 'completed'
  const isPvt = vehicle.spec.capability === 'PVT_ONLY'

  const progress =
    isSampling && vehicle.activeSession
      ? Math.min(1, vehicle.activeSession.attemptedEpochs / expectedEpochsForDuration(vehicle.activeSession.durationMin))
      : isCompleted
        ? 1
        : 0

  const ringR = 22
  const ringCirc = 2 * Math.PI * ringR
  const dashOffset = ringCirc * (1 - progress)

  return (
    <g
      transform={`translate(${vehicle.x.toFixed(1)} ${vehicle.y.toFixed(1)})`}
      style={{ cursor: 'pointer' }}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(vehicle.id)
      }}
      role="button"
      tabIndex={0}
      aria-label={`${vehicle.spec.name} · ${vehicle.status}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(vehicle.id)
        }
      }}
    >
      {/* Animated GNSS satellite reception pulse rings while sampling */}
      {isSampling && !isPvt && (
        <g className="gnss-pulse-group" pointerEvents="none">
          <circle r="24" fill="none" stroke="#4CAF78" strokeWidth="2" className="fw-pulse-ring" />
          <circle r="36" fill="none" stroke="#479DCC" strokeWidth="1.5" className="fw-pulse-ring-slow" />
        </g>
      )}
      {isSampling && isPvt && (
        <circle
          r="25"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="2"
          strokeDasharray="4 4"
          pointerEvents="none"
        />
      )}

      {/* Selection halo */}
      {selected && (
        <circle
          r="27"
          fill="#FF703D"
          fillOpacity="0.18"
          stroke="#FF703D"
          strokeWidth="2.5"
          pointerEvents="none"
        />
      )}

      {/* Observation progress arc */}
      {(isSampling || isCompleted) && (
        <g transform="rotate(-90)" pointerEvents="none">
          <circle r={ringR} fill="none" stroke="#142B2B" strokeOpacity="0.22" strokeWidth="3.5" />
          <circle
            r={ringR}
            fill="none"
            stroke={isPvt ? '#F59E0B' : isCompleted ? '#4CAF78' : '#479DCC'}
            strokeWidth="3.5"
            strokeDasharray={ringCirc}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Top-down rotated vehicle body */}
      <g transform={`rotate(${vehicle.headingDeg.toFixed(1)}) translate(-20 -11)`}>
        <VehicleTopDownSprite
          archetype={vehicle.spec.archetype}
          bodyColor={vehicle.spec.bodyColor}
          accentColor={vehicle.spec.accentColor}
          size={40}
        />
      </g>

      {/* Compact badge pill */}
      <g transform="translate(0 -26)" pointerEvents="none">
        <rect
          x="-24"
          y="-9"
          width="48"
          height="16"
          rx="8"
          fill={isPvt ? '#78350F' : isCompleted ? '#123B32' : isTraveling ? '#1E3A5F' : '#142B2B'}
          stroke="#F6F3EB"
          strokeWidth="1.2"
        />
        <text
          x="0"
          y="2"
          textAnchor="middle"
          fill="#F6F3EB"
          fontSize="8.5"
          fontWeight="700"
          fontFamily="ui-monospace, monospace"
        >
          {vehicle.spec.code}
          {isSampling && vehicle.activeSession
            ? `·${vehicle.activeSession.validEpochs}/${expectedEpochsForDuration(vehicle.activeSession.durationMin)}`
            : isTraveling
              ? '·GO'
              : isCompleted
                ? '·OK'
                : '·HUB'}
        </text>
      </g>
    </g>
  )
}
