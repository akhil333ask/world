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

export default router;
