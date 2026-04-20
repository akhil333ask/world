import { useEffect, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";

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
  seen?: number;
  r?: string;
  messages?: number;
}

type FilterMode = "civil" | "military";

const MIL_COLOR = "#ff6b35";
const CIV_COLOR = "#00ffff";

function formatAlt(alt: number | string | undefined): string {
  if (alt === undefined || alt === null) return "N/A";
  if (alt === "ground") return "GND";
  const n = Number(alt);
  if (isNaN(n)) return String(alt);
  return `${n.toLocaleString()} ft`;
}

function formatSpeed(gs: number | undefined): string {
  if (gs === undefined || gs === null) return "N/A";
  return `${Math.round(gs)} kts`;
}

function formatCallsign(a: Aircraft): string {
  return (a.flight?.trim() || a.hex?.toUpperCase() || "UNKNOWN");
}

function AircraftSVG({ isMil, size = 14 }: { isMil: boolean; size?: number }) {
  const color = isMil ? MIL_COLOR : CIV_COLOR;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2 L16 18 L12 15 L8 18 Z" />
      <path d="M6 10 L18 10 L17 13 L12 11 L7 13 Z" fill={color} opacity="0.7" />
    </svg>
  );
}

function StatRow({ label, value, valueClass = "" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={`detail-value ${valueClass}`}>{value}</span>
    </div>
  );
}

function WebGLFallback() {
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ background: "#020408" }}>
      <div className="text-center p-8" style={{ maxWidth: "400px" }}>
        <div
          className="mb-4"
          style={{
            fontSize: "10px",
            letterSpacing: "0.3em",
            color: "rgba(0,255,255,0.4)",
            textTransform: "uppercase",
          }}
        >
          SYSTEM NOTICE
        </div>
        <div
          className="mb-2"
          style={{
            fontSize: "14px",
            letterSpacing: "0.15em",
            color: "#00ffff",
            textShadow: "0 0 10px rgba(0,255,255,0.5)",
          }}
        >
          WebGL Required
        </div>
        <div
          style={{
            fontSize: "10px",
            letterSpacing: "0.08em",
            color: "rgba(0,255,255,0.5)",
            lineHeight: 1.8,
          }}
        >
          The 3D map renderer requires WebGL acceleration.
          <br />
          This preview environment has hardware graphics
          <br />
          acceleration disabled.
          <br /><br />
          Deploy the app or open in a standard browser
          <br />
          to experience the full WORLDVIEW interface.
        </div>
        <div
          className="mt-6 px-4 py-2 inline-block"
          style={{
            border: "1px solid rgba(0,255,255,0.3)",
            color: "rgba(0,255,255,0.6)",
            fontSize: "9px",
            letterSpacing: "0.2em",
          }}
        >
          ADS-B LIVE FEED ACTIVE — MAP RENDERING UNAVAILABLE
        </div>
      </div>
    </div>
  );
}

export default function WorldviewMap() {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());

  const [mode, setMode] = useState<FilterMode>("civil");
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [selectedAircraft, setSelectedAircraft] = useState<Aircraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [civCount, setCivCount] = useState(0);
  const [milCount, setMilCount] = useState(0);
  const [webglError, setWebglError] = useState(false);
  const selectedRef = useRef<Aircraft | null>(null);

  selectedRef.current = selectedAircraft;

  const handleSelectAircraft = useCallback((a: Aircraft) => {
    setSelectedAircraft(a);
    if (mapRef.current && a.lat !== undefined && a.lon !== undefined) {
      mapRef.current.flyTo({
        center: [a.lon, a.lat],
        zoom: Math.max(mapRef.current.getZoom(), 6),
        duration: 800,
      });
    }
  }, []);

  const fetchData = useCallback(async (currentMode: FilterMode) => {
    setLoading(true);
    setError(null);
    try {
      let data: Aircraft[] = [];

      const base = import.meta.env.BASE_URL.replace(/\/$/, "");

      if (currentMode === "military") {
        const res = await fetch(`${base}/api/proxy/adsb/mil`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const raw: Aircraft[] = json.ac || json.aircraft || [];
        data = raw.filter((a) => a.lat !== undefined && a.lon !== undefined);
        setMilCount(data.length);
      } else {
        const res = await fetch(`${base}/api/proxy/adsb/global`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const raw: Aircraft[] = json.ac || json.aircraft || [];
        data = raw
          .filter((a) => a.lat !== undefined && a.lon !== undefined)
          .slice(0, 800);
        setCivCount(data.length);
      }

      setAircraft(data);
      setLastUpdate(new Date());
    } catch (e: unknown) {
      if (e instanceof Error && e.name !== "AbortError") {
        setError("FEED INTERRUPTED");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!mapContainer.current) return;
    if (webglError) return;

    let map: maplibregl.Map;

    try {
      map = new maplibregl.Map({
        container: mapContainer.current,
        style: {
          version: 8,
          sources: {
            carto: {
              type: "raster",
              tiles: [
                "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
                "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
                "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
              ],
              tileSize: 256,
              attribution: "© CARTO © OpenStreetMap contributors",
              maxzoom: 19,
            },
          },
          layers: [
            {
              id: "carto-tiles",
              type: "raster",
              source: "carto",
              minzoom: 0,
              maxzoom: 22,
            },
          ],
          glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        },
        center: [0, 20],
        zoom: 2.5,
        minZoom: 1,
        maxZoom: 16,
        attributionControl: false,
        failIfMajorPerformanceCaveat: false,
      });

      map.on("error", (e) => {
        const msg = (e.error as Error)?.message || "";
        if (msg.includes("WebGL") || msg.includes("webgl") || msg.includes("context")) {
          setWebglError(true);
        }
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

      mapRef.current = map;
    } catch {
      setWebglError(true);
    }

    return () => {
      try {
        map?.remove();
      } catch {
        // ignore
      }
      mapRef.current = null;
    };
  }, [webglError]);

  useEffect(() => {
    fetchData(mode);
  }, [mode, fetchData]);

  useEffect(() => {
    const interval = setInterval(() => fetchData(mode), 10000);
    return () => clearInterval(interval);
  }, [mode, fetchData]);

  useEffect(() => {
    if (!selectedAircraft) return;
    const updated = aircraft.find((a) => a.hex === selectedAircraft.hex);
    if (updated) {
      setSelectedAircraft(updated);
    }
  }, [aircraft]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || webglError) return;

    const isMil = mode === "military";
    const color = isMil ? MIL_COLOR : CIV_COLOR;
    const existingKeys = new Set(markersRef.current.keys());
    const newKeys = new Set<string>();

    aircraft.forEach((a) => {
      if (a.lat === undefined || a.lon === undefined) return;
      const key = a.hex;
      newKeys.add(key);

      const heading = a.track ?? 0;
      const isSelected = selectedRef.current?.hex === key;
      const markerColor = isSelected ? (isMil ? "#ff8c42" : "#aaffff") : color;

      const makeMarkerEl = () => {
        const el = document.createElement("div");
        el.className = "aircraft-marker";
        el.style.cssText = "width:20px;height:20px;display:flex;align-items:center;justify-content:center;cursor:pointer;";

        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("width", isSelected ? "18" : "12");
        svg.setAttribute("height", isSelected ? "18" : "12");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", markerColor);
        svg.style.transform = `rotate(${heading}deg)`;
        svg.style.filter = `drop-shadow(0 0 ${isSelected ? "5px" : "2px"} ${markerColor})`;

        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", "M12 2 L16 18 L12 15 L8 18 Z");
        svg.appendChild(path);

        const wing = document.createElementNS(svgNS, "path");
        wing.setAttribute("d", "M6 10 L18 10 L17 13 L12 11 L7 13 Z");
        wing.setAttribute("fill", markerColor);
        wing.setAttribute("opacity", "0.7");
        svg.appendChild(wing);

        el.appendChild(svg);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelectedAircraft(a);
        });
        return el;
      };

      if (markersRef.current.has(key)) {
        const existing = markersRef.current.get(key)!;
        existing.setLngLat([a.lon!, a.lat!]);
        const newEl = makeMarkerEl();
        const oldEl = existing.getElement();
        oldEl.innerHTML = newEl.innerHTML;
        oldEl.style.cssText = newEl.style.cssText;
      } else {
        const el = makeMarkerEl();
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([a.lon, a.lat])
          .addTo(map);
        markersRef.current.set(key, marker);
      }
    });

    existingKeys.forEach((key) => {
      if (!newKeys.has(key)) {
        markersRef.current.get(key)?.remove();
        markersRef.current.delete(key);
      }
    });
  }, [aircraft, mode, webglError]);

  useEffect(() => {
    if (webglError) return;
    markersRef.current.forEach((marker, key) => {
      const a = aircraft.find((ac) => ac.hex === key);
      if (!a) return;
      const isMil = mode === "military";
      const color = isMil ? MIL_COLOR : CIV_COLOR;
      const isSelected = selectedAircraft?.hex === key;
      const heading = a.track ?? 0;
      const markerColor = isSelected ? (isMil ? "#ff8c42" : "#aaffff") : color;

      const el = marker.getElement();
      const svgNS = "http://www.w3.org/2000/svg";
      el.innerHTML = "";

      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("width", isSelected ? "18" : "12");
      svg.setAttribute("height", isSelected ? "18" : "12");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", markerColor);
      svg.style.transform = `rotate(${heading}deg)`;
      svg.style.filter = `drop-shadow(0 0 ${isSelected ? "5px" : "2px"} ${markerColor})`;

      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", "M12 2 L16 18 L12 15 L8 18 Z");
      svg.appendChild(path);

      const wing = document.createElementNS(svgNS, "path");
      wing.setAttribute("d", "M6 10 L18 10 L17 13 L12 11 L7 13 Z");
      wing.setAttribute("fill", markerColor);
      wing.setAttribute("opacity", "0.7");
      svg.appendChild(wing);

      el.appendChild(svg);
    });
  }, [selectedAircraft, aircraft, mode, webglError]);

  const displayedAircraft = aircraft.slice(0, 80);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black select-none" style={{ fontFamily: "'Share Tech Mono', 'Courier New', monospace" }}>
      <div ref={mapContainer} className="absolute inset-0" />

      {webglError && <WebGLFallback />}

      {!webglError && <div className="grid-overlay" />}

      <div className="absolute left-0 top-0 bottom-0 z-10 flex flex-col" style={{ width: "300px" }}>
        <div className="glass-panel h-full flex flex-col overflow-hidden relative" style={{ borderRadius: 0, borderLeft: "none", borderTop: "none", borderBottom: "none" }}>
          <div className="scan-line" />

          <div className="px-4 pt-4 pb-3 flex-shrink-0">
            <div className="flex items-center gap-2 mb-1">
              <div className="status-indicator status-live pulse-dot" />
              <span style={{ fontSize: "13px", letterSpacing: "0.35em", color: "#00ffff", textShadow: "0 0 8px rgba(0,255,255,0.5)", textTransform: "uppercase", fontWeight: 700 }}>
                WORLDVIEW
              </span>
              <span className="blink ml-auto" style={{ color: "rgba(0,255,255,0.6)", fontSize: "10px" }}>_</span>
            </div>
            <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase" }}>
              TACTICAL GEOSPATIAL INTEL SYS
            </div>
          </div>

          <div className="cyber-separator mx-4" />

          <div className="px-4 pb-3 flex-shrink-0">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded p-2" style={{ background: "rgba(0,255,255,0.04)", border: "1px solid rgba(0,255,255,0.1)" }}>
                <div style={{ fontSize: "8px", letterSpacing: "0.15em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase", marginBottom: "4px" }}>CIVIL</div>
                <div style={{ color: CIV_COLOR, fontSize: "20px", fontWeight: "700", lineHeight: 1 }}>
                  {civCount > 0 ? civCount.toLocaleString() : mode === "civil" && loading ? "…" : "—"}
                </div>
              </div>
              <div className="rounded p-2" style={{ background: "rgba(255,107,53,0.04)", border: "1px solid rgba(255,107,53,0.1)" }}>
                <div style={{ fontSize: "8px", letterSpacing: "0.15em", color: "rgba(255,107,53,0.4)", textTransform: "uppercase", marginBottom: "4px" }}>MILITARY</div>
                <div style={{ color: MIL_COLOR, fontSize: "20px", fontWeight: "700", lineHeight: 1 }}>
                  {milCount > 0 ? milCount.toLocaleString() : mode === "military" && loading ? "…" : "—"}
                </div>
              </div>
            </div>
          </div>

          <div className="cyber-separator mx-4" />

          <div className="px-4 pb-3 flex-shrink-0">
            <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase", marginBottom: "8px" }}>
              DATA FEED FILTER
            </div>
            <div className="flex gap-2">
              <button
                className={`mode-btn flex-1 py-2 border rounded ${mode === "civil" ? "active-civil" : "inactive"}`}
                style={{ fontSize: "9px", letterSpacing: "0.08em" }}
                onClick={() => setMode("civil")}
              >
                PUBLIC AVIATION
              </button>
              <button
                className={`mode-btn flex-1 py-2 border rounded ${mode === "military" ? "active-mil" : "inactive"}`}
                style={{ fontSize: "9px", letterSpacing: "0.08em" }}
                onClick={() => setMode("military")}
              >
                MILITARY ASSETS
              </button>
            </div>
          </div>

          <div className="cyber-separator mx-4" />

          {selectedAircraft && (
            <>
              <div className="px-4 pb-3 flex-shrink-0">
                <div className="flex items-center justify-between mb-2">
                  <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase" }}>SELECTED TARGET</div>
                  <button
                    onClick={() => setSelectedAircraft(null)}
                    style={{ fontSize: "8px", letterSpacing: "0.1em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase" }}
                    className="hover:text-white transition-colors"
                  >
                    [CLEAR]
                  </button>
                </div>

                <div
                  className="rounded p-3 relative"
                  style={{
                    background: mode === "military" ? "rgba(255,107,53,0.05)" : "rgba(0,255,255,0.05)",
                    border: `1px solid ${mode === "military" ? "rgba(255,107,53,0.25)" : "rgba(0,255,255,0.25)"}`,
                  }}
                >
                  <div
                    style={{
                      fontSize: "15px",
                      fontWeight: "700",
                      letterSpacing: "0.15em",
                      color: mode === "military" ? MIL_COLOR : CIV_COLOR,
                      textShadow: `0 0 10px ${mode === "military" ? MIL_COLOR : CIV_COLOR}`,
                      marginBottom: "8px",
                      textTransform: "uppercase",
                    }}
                  >
                    {formatCallsign(selectedAircraft)}
                  </div>

                  <StatRow label="ICAO HEX" value={selectedAircraft.hex?.toUpperCase() || "N/A"} valueClass={mode === "military" ? "tag-mil" : "tag-civil"} />
                  <StatRow label="TYPE / DESC" value={selectedAircraft.t || selectedAircraft.desc || "UNKNOWN"} />
                  <StatRow label="ALTITUDE" value={formatAlt(selectedAircraft.alt_baro)} valueClass={mode === "military" ? "tag-mil" : "tag-civil"} />
                  <StatRow label="GROUND SPD" value={formatSpeed(selectedAircraft.gs)} />
                  <StatRow label="HEADING" value={selectedAircraft.track !== undefined ? `${Math.round(selectedAircraft.track)}°` : "N/A"} />
                  <StatRow label="SQUAWK" value={selectedAircraft.squawk || "—"} valueClass={selectedAircraft.squawk === "7700" || selectedAircraft.squawk === "7600" || selectedAircraft.squawk === "7500" ? "tag-mil" : ""} />
                  {selectedAircraft.r && <StatRow label="REGISTRATION" value={selectedAircraft.r} />}
                  <StatRow
                    label="POSITION"
                    value={selectedAircraft.lat !== undefined && selectedAircraft.lon !== undefined
                      ? `${selectedAircraft.lat.toFixed(3)}, ${selectedAircraft.lon.toFixed(3)}`
                      : "N/A"}
                  />
                </div>
              </div>

              <div className="cyber-separator mx-4" />
            </>
          )}

          <div className="px-4 pb-2 flex-shrink-0 flex items-center justify-between">
            <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase" }}>CONTACT LIST</div>
            <div style={{ fontSize: "8px", letterSpacing: "0.1em", color: "rgba(0,255,255,0.4)" }}>
              {aircraft.length > 0 ? `${Math.min(displayedAircraft.length, aircraft.length)} / ${aircraft.length}` : "NO SIGNAL"}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pb-4 flex flex-col gap-1 min-h-0">
            {loading && aircraft.length === 0 && (
              <div className="flex items-center justify-center h-16">
                <div className="pulse-dot" style={{ color: "rgba(0,255,255,0.5)", fontSize: "9px", letterSpacing: "0.2em" }}>
                  SCANNING AIRSPACE...
                </div>
              </div>
            )}

            {error && (
              <div className="text-center py-4" style={{ color: MIL_COLOR, fontSize: "9px", letterSpacing: "0.15em" }}>
                {error}
              </div>
            )}

            {displayedAircraft.map((a) => {
              const isSelected = selectedAircraft?.hex === a.hex;
              const isMil = mode === "military";
              return (
                <div
                  key={a.hex}
                  className={`aircraft-list-item ${isSelected ? (isMil ? "selected-mil" : "selected") : ""}`}
                  onClick={() => handleSelectAircraft(a)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AircraftSVG isMil={isMil} size={10} />
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: "600",
                          letterSpacing: "0.08em",
                          color: isMil ? MIL_COLOR : CIV_COLOR,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatCallsign(a)}
                      </span>
                    </div>
                    {a.alt_baro !== undefined && (
                      <span style={{ fontSize: "8px", letterSpacing: "0.05em", color: "rgba(0,255,255,0.4)", flexShrink: 0 }}>
                        {formatAlt(a.alt_baro)}
                      </span>
                    )}
                  </div>
                  {a.t && (
                    <div style={{ fontSize: "8px", letterSpacing: "0.05em", color: "rgba(0,255,255,0.3)", marginTop: "2px" }}>{a.t}</div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="cyber-separator mx-4" />
          <div className="px-4 py-2 flex-shrink-0 flex items-center justify-between">
            <div style={{ fontSize: "8px", letterSpacing: "0.1em", color: "rgba(0,255,255,0.4)" }}>
              {lastUpdate ? `UPD ${lastUpdate.toLocaleTimeString()}` : "INIT"}
            </div>
            <div className="flex items-center gap-1">
              {loading && (
                <div className="pulse-dot" style={{ width: "5px", height: "5px", borderRadius: "50%", background: "rgba(0,255,255,0.8)", boxShadow: "0 0 4px rgba(0,255,255,0.8)", display: "inline-block" }} />
              )}
              <div style={{ fontSize: "8px", letterSpacing: "0.12em", color: "rgba(0,255,255,0.4)" }}>ADS-B LIVE</div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute top-4 right-4 z-10 flex flex-col gap-2" style={{ width: "170px" }}>
        <div className="glass-panel rounded p-3">
          <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase", marginBottom: "8px" }}>MAP LEGEND</div>
          <div className="flex items-center gap-2 mb-2">
            <AircraftSVG isMil={false} size={10} />
            <span style={{ fontSize: "8px", letterSpacing: "0.1em", color: CIV_COLOR }}>PUBLIC AVIATION</span>
          </div>
          <div className="flex items-center gap-2">
            <AircraftSVG isMil={true} size={10} />
            <span style={{ fontSize: "8px", letterSpacing: "0.1em", color: MIL_COLOR }}>MILITARY ASSET</span>
          </div>
        </div>

        <div className="glass-panel rounded p-3">
          <div style={{ fontSize: "8px", letterSpacing: "0.2em", color: "rgba(0,255,255,0.4)", textTransform: "uppercase", marginBottom: "4px" }}>FEED SOURCE</div>
          <div style={{ fontSize: "9px", letterSpacing: "0.1em", color: "rgba(0,255,255,0.7)" }}>ADSB.LOL</div>
          <div style={{ height: "2px", background: "rgba(0,255,255,0.1)", borderRadius: "1px", overflow: "hidden", marginTop: "8px" }}>
            <div
              style={{
                height: "100%",
                background: "linear-gradient(90deg, rgba(0,255,255,0.6), rgba(0,255,255,1))",
                borderRadius: "1px",
                transition: "width 0.8s ease",
                width: loading ? "30%" : "100%",
              }}
            />
          </div>
          <div style={{ fontSize: "8px", color: "rgba(0,255,255,0.3)", marginTop: "4px", letterSpacing: "0.05em" }}>
            REFRESH: 10s
          </div>
        </div>
      </div>
    </div>
  );
}
