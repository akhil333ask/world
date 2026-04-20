import { Router } from "express";

const router = Router();

const ADSB_BASE = "https://api.adsb.lol/v2";

async function fetchAdsb(path: string): Promise<unknown> {
  const res = await fetch(`${ADSB_BASE}${path}`, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "WORLDVIEW/1.0",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`adsb.lol returned ${res.status}`);
  }
  return res.json();
}

router.get("/proxy/adsb/mil", async (req, res) => {
  try {
    const data = await fetchAdsb("/mil");
    res.json(data);
  } catch (err: unknown) {
    req.log.error({ err }, "adsb mil proxy error");
    res.status(502).json({ error: "upstream error" });
  }
});

router.get("/proxy/adsb/global", async (req, res) => {
  try {
    const data = await fetchAdsb("/point/0/0/20000");
    res.json(data);
  } catch (err: unknown) {
    req.log.error({ err }, "adsb global proxy error");
    res.status(502).json({ error: "upstream error" });
  }
});

router.get("/proxy/adsb/area", async (req, res) => {
  const lat = parseFloat(req.query["lat"] as string);
  const lon = parseFloat(req.query["lon"] as string);
  const radius = parseInt(req.query["radius"] as string, 10);

  if (isNaN(lat) || isNaN(lon) || isNaN(radius) || radius < 10 || radius > 20000) {
    res.status(400).json({ error: "invalid params: lat, lon, radius (10-20000) required" });
    return;
  }

  const clampedLat = Math.max(-90, Math.min(90, lat));
  const clampedLon = Math.max(-180, Math.min(180, lon));

  try {
    const data = await fetchAdsb(`/point/${clampedLat}/${clampedLon}/${radius}`);
    res.json(data);
  } catch (err: unknown) {
    req.log.error({ err }, "adsb area proxy error");
    res.status(502).json({ error: "upstream error" });
  }
});

export default router;
