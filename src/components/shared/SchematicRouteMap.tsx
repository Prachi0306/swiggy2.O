import React from 'react';
import { MapCoords } from '../../types';

interface MapPoint {
  id: string;
  label: string;
  sublabel?: string;
  coords: MapCoords;
  kind: 'restaurant' | 'user' | 'peer';
  completed?: boolean;
}

interface SchematicRouteMapProps {
  restaurantName: string;
  restaurantCoords: MapCoords;
  points: MapPoint[];
  feasible?: boolean;
  caption?: string;
  /** Optional 0..1 progress along route for live tracking */
  riderProgress?: number;
}

function interpolateAlongPolyline(coords: MapCoords[], progress: number): MapCoords | null {
  if (coords.length < 2) return null;
  const clamped = Math.max(0, Math.min(1, progress));
  const totalSegments = coords.length - 1;
  const scaled = clamped * totalSegments;
  const segIndex = Math.min(totalSegments - 1, Math.floor(scaled));
  const localT = scaled - segIndex;
  const a = coords[segIndex];
  const b = coords[segIndex + 1];
  return {
    x: a.x + (b.x - a.x) * localT,
    y: a.y + (b.y - a.y) * localT,
  };
}

export const SchematicRouteMap: React.FC<SchematicRouteMapProps> = ({
  restaurantName,
  restaurantCoords,
  points,
  feasible = true,
  caption,
  riderProgress,
}) => {
  const allStops = [restaurantCoords, ...points.map((p) => p.coords)];
  const polylinePoints = allStops.map((c) => `${c.x},${c.y}`).join(' ');
  const riderCoords =
    riderProgress !== undefined
      ? interpolateAlongPolyline(allStops, riderProgress)
      : null;

  return (
    <div className="bg-white rounded-2xl border border-[#F0E6DC] overflow-hidden">
      <div className="px-4 py-2.5 bg-[#FFF9F3] border-b border-[#F0E6DC] flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#242424]">
          {riderProgress !== undefined
            ? 'Live Multi-Stop Route Preview'
            : 'Simulated Corridor & Approximate Drop-Offs'}
        </span>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            feasible
              ? 'bg-emerald-50 text-[#16834A] border border-emerald-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {feasible ? 'Feasible Corridor' : 'Detour Too Large'}
        </span>
      </div>

      <div className="relative bg-[#FCF6EE] p-3">
        <svg
          viewBox="0 0 100 100"
          className="w-full h-48 sm:h-52 rounded-xl bg-[#FFFDF9] border border-[#F0E6DC]"
          role="img"
          aria-label="Schematic multi-stop delivery corridor"
        >
          {/* Subtle road grid */}
          <g stroke="#F0E6DC" strokeWidth="0.6">
            <line x1="0" y1="25" x2="100" y2="25" />
            <line x1="0" y1="50" x2="100" y2="50" />
            <line x1="0" y1="75" x2="100" y2="75" />
            <line x1="25" y1="0" x2="25" y2="100" />
            <line x1="50" y1="0" x2="50" y2="100" />
            <line x1="75" y1="0" x2="75" y2="100" />
          </g>

          {/* Local student cluster ring */}
          <circle
            cx="65"
            cy="66"
            r="16"
            fill="#FC8019"
            fillOpacity="0.07"
            stroke="#FC8019"
            strokeOpacity="0.25"
            strokeDasharray="2 2"
            strokeWidth="0.7"
          />
          <text
            x="65"
            y="88"
            textAnchor="middle"
            fontSize="3.2"
            fill="#686868"
            fontWeight="600"
          >
            Student Cluster Zone (~1.2 km)
          </text>

          {/* Route polyline */}
          <polyline
            fill="none"
            stroke={feasible ? '#FC8019' : '#DC2626'}
            strokeWidth="1.5"
            strokeDasharray="2.5 2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />

          {/* Restaurant pickup marker */}
          <g transform={`translate(${restaurantCoords.x}, ${restaurantCoords.y})`}>
            <circle r="3.6" fill="#242424" stroke="#FFFFFF" strokeWidth="1" />
            <text
              y="-5.5"
              textAnchor="middle"
              fontSize="3.4"
              fill="#242424"
              fontWeight="700"
            >
              {restaurantName}
            </text>
          </g>

          {/* Drop-off markers */}
          {points.map((pt, index) => {
            const fill =
              pt.kind === 'user'
                ? '#FC8019'
                : pt.completed
                ? '#16834A'
                : '#2563EB';
            const labelOffsetY = index % 2 === 0 ? -5.0 : 6.4;
            return (
              <g key={pt.id} transform={`translate(${pt.coords.x}, ${pt.coords.y})`}>
                <circle r="3.2" fill={fill} stroke="#FFFFFF" strokeWidth="1" />
                <text
                  y="0.9"
                  textAnchor="middle"
                  fontSize="2.8"
                  fill="#FFFFFF"
                  fontWeight="700"
                >
                  {index + 1}
                </text>
                <text
                  x="0"
                  y={labelOffsetY}
                  textAnchor="middle"
                  fontSize="3.1"
                  fill="#242424"
                  fontWeight="600"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}

          {/* Moving delivery partner marker */}
          {riderCoords && (
            <g transform={`translate(${riderCoords.x}, ${riderCoords.y})`}>
              <circle r="4.6" fill="#FC8019" fillOpacity="0.25" />
              <circle r="2.7" fill="#16834A" stroke="#FFFFFF" strokeWidth="0.9" />
            </g>
          )}
        </svg>

        {caption && (
          <p className="text-[11px] text-[#686868] mt-2 text-center">{caption}</p>
        )}
      </div>
    </div>
  );
};
