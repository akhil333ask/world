import { useRef, useEffect, useState, useCallback } from "react";
import Globe, { GlobeMethods } from "react-globe.gl";

interface Aircraft {
  hex: string;
  flight?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | string;
  gs?: number;
  track?: number;
  squawk?: string;
  t?: string;
  desc?: string;
  r?: string;
}

interface GlobeViewProps {
  aircraft: Aircraft[];
  isMilitary: boolean;
  selectedAircraft: Aircraft | null;
  onSelectAircraft: (a: Aircraft) => void;
}

const MIL_COLOR = "#ff6b35";
const CIV_COLOR = "#00ffff";
const MIL_COLOR_SEL = "#ff8c42";
const CIV_COLOR_SEL = "#aaffff";

const EARTH_NIGHT = "https://unpkg.com/three-globe/example/img/earth-night.jpg";
const EARTH_TOPOLOGY = "https://unpkg.com/three-globe/example/img/earth-topology.png";
const NIGHT_SKY = "https://unpkg.com/three-globe/example/img/night-sky.png";

function formatCallsign(a: Aircraft): string {
  return a.flight?.trim() || a.hex?.toUpperCase() || "UNKNOWN";
}

export default function GlobeView({ aircraft, isMilitary, selectedAircraft, onSelectAircraft }: GlobeViewProps) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setDims({ width, height });
    });
    obs.observe(el);
    setDims({ width: el.clientWidth, height: el.clientHeight });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const controls = g.controls();
    controls.autoRotate = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 120;
    controls.maxDistance = 800;
    g.pointOfView({ lat: 25, lng: 10, altitude: 2.2 }, 0);
  }, []);

  const points = aircraft.filter((a) => a.lat !== undefined && a.lon !== undefined);

  const getPointColor = useCallback(
    (a: object) => {
      const ac = a as Aircraft;
      if (selectedAircraft && ac.hex === selectedAircraft.hex) {
        return isMilitary ? MIL_COLOR_SEL : CIV_COLOR_SEL;
      }
      return isMilitary ? MIL_COLOR : CIV_COLOR;
    },
    [isMilitary, selectedAircraft]
  );

  const getPointRadius = useCallback(
    (a: object) => {
      const ac = a as Aircraft;
      return selectedAircraft && ac.hex === selectedAircraft.hex ? 0.55 : 0.28;
    },
    [selectedAircraft]
  );

  const getPointAltitude = useCallback(
    (a: object) => {
      const ac = a as Aircraft;
      if (ac.alt_baro === undefined || ac.alt_baro === "ground") return 0.005;
      const ft = Number(ac.alt_baro);
      if (isNaN(ft)) return 0.005;
      return 0.005 + (ft / 45000) * 0.06;
    },
    []
  );

  const getPointLabel = useCallback((a: object) => {
    const ac = a as Aircraft;
    const color = isMilitary ? MIL_COLOR : CIV_COLOR;
    return `
      <div style="font-family:'Share Tech Mono',monospace;background:rgba(2,4,8,0.92);border:1px solid ${color}33;padding:6px 9px;border-radius:2px;pointer-events:none">
        <div style="color:${color};font-size:11px;font-weight:700;letter-spacing:0.12em;margin-bottom:3px">${formatCallsign(ac)}</div>
        ${ac.t ? `<div style="color:${color}88;font-size:9px;letter-spacing:0.08em">${ac.t}</div>` : ""}
        ${ac.alt_baro !== undefined ? `<div style="color:${color}66;font-size:9px;margin-top:2px">${ac.alt_baro === "ground" ? "GND" : `FL${Math.round(Number(ac.alt_baro) / 100)}`}</div>` : ""}
      </div>
    `;
  }, [isMilitary]);

  const handlePointClick = useCallback(
    (point: object) => {
      const ac = point as Aircraft;
      const found = aircraft.find((a) => a.hex === ac.hex);
      if (found) {
        onSelectAircraft(found);
        if (globeRef.current && found.lat !== undefined && found.lon !== undefined) {
          const current = globeRef.current.pointOfView();
          globeRef.current.pointOfView(
            { lat: found.lat, lng: found.lon!, altitude: Math.min(current.altitude ?? 2, 1.5) },
            800
          );
        }
      }
    },
    [aircraft, onSelectAircraft]
  );

  return (
    <div
      ref={containerRef}
      style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000005" }}
    >
      <Globe
        ref={globeRef}
        width={dims.width}
        height={dims.height}
        globeImageUrl={EARTH_NIGHT}
        bumpImageUrl={EARTH_TOPOLOGY}
        backgroundImageUrl={NIGHT_SKY}
        atmosphereColor={isMilitary ? "#ff6b35" : "#00ccff"}
        atmosphereAltitude={0.22}
        pointsData={points}
        pointLat="lat"
        pointLng="lon"
        pointAltitude={getPointAltitude}
        pointRadius={getPointRadius}
        pointColor={getPointColor}
        pointLabel={getPointLabel}
        onPointClick={handlePointClick}
        pointsMerge={false}
        enablePointerInteraction={true}
      />

      <div style={{
        position: "absolute", inset: 0, pointerEvents: "none",
        background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,5,0.7) 100%)",
        zIndex: 1,
      }} />

      <div style={{
        position: "absolute", bottom: 12, right: 12, zIndex: 5,
        fontSize: "8px", letterSpacing: "0.15em", color: "rgba(0,200,255,0.35)",
        fontFamily: "'Share Tech Mono',monospace", textTransform: "uppercase",
        background: "rgba(2,4,8,0.7)", border: "1px solid rgba(0,200,255,0.1)",
        padding: "4px 8px", borderRadius: 2,
      }}>
        3D ORBITAL · DRAG TO ROTATE · SCROLL TO ZOOM
      </div>
    </div>
  );
}
