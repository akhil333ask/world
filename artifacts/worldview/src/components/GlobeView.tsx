import { useRef, useEffect, useMemo, useCallback } from "react";
import Globe, { GlobeMethods, GlobeProps } from "react-globe.gl";
import * as THREE from "three";
import type { MutableRefObject, ComponentType } from "react";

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

interface AircraftWithMeta extends Aircraft {
  _selected: boolean;
  _isMil: boolean;
}

interface GlobeViewProps {
  aircraft: Aircraft[];
  isMilitary: boolean;
  selectedAircraft: Aircraft | null;
  onSelectAircraft: (a: Aircraft) => void;
  width: number;
  height: number;
}

interface FullGlobeProps extends GlobeProps {
  customLayerLat?: string | ((d: object) => number);
  customLayerLng?: string | ((d: object) => number);
  customLayerAltitude?: string | number | ((d: object) => number);
  ref?: MutableRefObject<GlobeMethods | undefined>;
}

const GlobeExt = Globe as ComponentType<FullGlobeProps>;

const MIL_COLOR = "#ff6b35";
const CIV_COLOR = "#00ffff";
const MIL_COLOR_SEL = "#ff9966";
const CIV_COLOR_SEL = "#aaffff";

const EARTH_NIGHT = "https://unpkg.com/three-globe/example/img/earth-night.jpg";
const EARTH_TOPOLOGY = "https://unpkg.com/three-globe/example/img/earth-topology.png";
const NIGHT_SKY = "https://unpkg.com/three-globe/example/img/night-sky.png";

function formatCallsign(a: Aircraft): string {
  return a.flight?.trim() || a.hex?.toUpperCase() || "UNKNOWN";
}

function createAircraftTexture(color: string, selected: boolean): THREE.CanvasTexture {
  const SIZE = 64;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const cx = SIZE / 2;

  ctx.clearRect(0, 0, SIZE, SIZE);

  if (selected) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
  }

  ctx.fillStyle = color;

  ctx.beginPath();
  ctx.moveTo(cx, 2);
  ctx.lineTo(cx + SIZE * 0.26, SIZE - 4);
  ctx.lineTo(cx, SIZE * 0.7);
  ctx.lineTo(cx - SIZE * 0.26, SIZE - 4);
  ctx.closePath();
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(SIZE * 0.08, SIZE * 0.38, SIZE * 0.84, SIZE * 0.13);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(SIZE * 0.2, SIZE * 0.62, SIZE * 0.6, SIZE * 0.1);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function getAltFrac(alt: number | string | undefined): number {
  if (alt === undefined || alt === null || alt === "ground") return 0.004;
  const ft = Number(alt);
  if (isNaN(ft) || ft <= 0) return 0.004;
  return 0.004 + (Math.min(ft, 45000) / 45000) * 0.018;
}

export default function GlobeView({
  aircraft,
  isMilitary,
  selectedAircraft,
  onSelectAircraft,
  width,
  height,
}: GlobeViewProps) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);

  const textures = useRef<Record<string, THREE.CanvasTexture>>({
    [CIV_COLOR]: createAircraftTexture(CIV_COLOR, false),
    [MIL_COLOR]: createAircraftTexture(MIL_COLOR, false),
    [CIV_COLOR_SEL]: createAircraftTexture(CIV_COLOR_SEL, true),
    [MIL_COLOR_SEL]: createAircraftTexture(MIL_COLOR_SEL, true),
  });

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

  const globeData = useMemo<AircraftWithMeta[]>(
    () =>
      aircraft
        .filter((a) => a.lat !== undefined && a.lon !== undefined)
        .map((a) => ({
          ...a,
          _selected: a.hex === selectedAircraft?.hex,
          _isMil: isMilitary,
        })),
    [aircraft, selectedAircraft, isMilitary]
  );

  const customThreeObject = useCallback(
    (d: object): THREE.Object3D => {
      const ac = d as AircraftWithMeta;
      const color = ac._isMil
        ? ac._selected ? MIL_COLOR_SEL : MIL_COLOR
        : ac._selected ? CIV_COLOR_SEL : CIV_COLOR;

      const texture = textures.current[color] ?? textures.current[CIV_COLOR];
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        rotation: -((ac.track ?? 0) * Math.PI) / 180,
      });
      const sprite = new THREE.Sprite(mat);
      const s = ac._selected ? 2.2 : 1.4;
      sprite.scale.set(s, s, 1);
      return sprite;
    },
    []
  );

  const customThreeObjectUpdate = useCallback(
    (obj: THREE.Object3D, d: object) => {
      const ac = d as AircraftWithMeta;
      const sprite = obj as THREE.Sprite;
      sprite.material.rotation = -((ac.track ?? 0) * Math.PI) / 180;
      const s = ac._selected ? 2.2 : 1.4;
      sprite.scale.set(s, s, 1);
    },
    []
  );

  const customLayerLabel = useCallback((d: object): string => {
    const ac = d as AircraftWithMeta;
    const color = ac._isMil ? MIL_COLOR : CIV_COLOR;
    return `
      <div style="font-family:'Share Tech Mono',monospace;background:rgba(2,4,8,0.92);border:1px solid ${color}44;padding:6px 10px;border-radius:2px;pointer-events:none;white-space:nowrap">
        <div style="color:${color};font-size:11px;font-weight:700;letter-spacing:0.12em;margin-bottom:3px">${formatCallsign(ac)}</div>
        ${ac.t ? `<div style="color:${color}99;font-size:9px;letter-spacing:0.08em;margin-bottom:2px">${ac.t}</div>` : ""}
        ${ac.alt_baro !== undefined ? `<div style="color:${color}77;font-size:9px">${ac.alt_baro === "ground" ? "GND" : `FL${Math.round(Number(ac.alt_baro) / 100)}`}</div>` : ""}
      </div>
    `;
  }, []);

  const onCustomLayerClick = useCallback(
    (d: object) => {
      const ac = d as AircraftWithMeta;
      const found = aircraft.find((a) => a.hex === ac.hex);
      if (!found) return;
      onSelectAircraft(found);
      if (globeRef.current && found.lat !== undefined && found.lon !== undefined) {
        const cur = globeRef.current.pointOfView();
        globeRef.current.pointOfView(
          { lat: found.lat, lng: found.lon!, altitude: Math.min(cur.altitude ?? 2, 1.4) },
          700
        );
      }
    },
    [aircraft, onSelectAircraft]
  );

  const customLayerAltitude = useCallback(
    (d: object) => getAltFrac((d as AircraftWithMeta).alt_baro),
    []
  );

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000005" }}>
      <GlobeExt
        ref={globeRef}
        width={width}
        height={height}
        globeImageUrl={EARTH_NIGHT}
        bumpImageUrl={EARTH_TOPOLOGY}
        backgroundImageUrl={NIGHT_SKY}
        atmosphereColor={isMilitary ? "#ff6b35" : "#00ccff"}
        atmosphereAltitude={0.22}
        customLayerData={globeData}
        customLayerLat="lat"
        customLayerLng="lon"
        customLayerAltitude={customLayerAltitude}
        customThreeObject={customThreeObject}
        customThreeObjectUpdate={customThreeObjectUpdate}
        customLayerLabel={customLayerLabel}
        onCustomLayerClick={onCustomLayerClick}
        enablePointerInteraction={true}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,5,0.7) 100%)",
          zIndex: 1,
        }}
      />

      <div
        style={{
          position: "absolute",
          bottom: 12,
          right: 12,
          zIndex: 5,
          fontSize: "8px",
          letterSpacing: "0.15em",
          color: "rgba(0,200,255,0.35)",
          fontFamily: "'Share Tech Mono',monospace",
          textTransform: "uppercase",
          background: "rgba(2,4,8,0.7)",
          border: "1px solid rgba(0,200,255,0.1)",
          padding: "4px 8px",
          borderRadius: 2,
        }}
      >
        3D ORBITAL · DRAG TO ROTATE · SCROLL TO ZOOM
      </div>
    </div>
  );
}
