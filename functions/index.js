const functions = require("firebase-functions");
const https = require("https");
const crypto = require("crypto");

// ── Helper: firma HMAC-SHA256 igual que Bitget exige ──────────────────────────
function signBitget(secret, timestamp, method, path, body = "") {
  const msg = timestamp + method.toUpperCase() + path + (body || "");
  return crypto.createHmac("sha256", secret).update(msg).digest("base64");
}

// ── Helper: petición HTTPS a Bitget ──────────────────────────────────────────
function bitgetRequest(apiKey, apiSecret, apiPass, method, path, body = "") {
  return new Promise((resolve, reject) => {
    const ts = Date.now().toString();
    const sign = signBitget(apiSecret, ts, method, path, body);
    const options = {
      hostname: "api.bitget.com",
      path,
      method,
      headers: {
        "ACCESS-KEY": apiKey,
        "ACCESS-SIGN": sign,
        "ACCESS-TIMESTAMP": ts,
        "ACCESS-PASSPHRASE": apiPass,
        "Content-Type": "application/json",
      },
    };
    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error("Respuesta inválida de Bitget: " + data.substring(0, 100))); }
      });
    });
    req.on("error", reject);
    if (body && method !== "GET") req.write(body);
    req.end();
  });
}

// ── CORS headers ─────────────────────────────────────────────────────────────
function setCors(res) {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
}

// ── Función: probar conexión (GET /api/v2/spot/account/info) ─────────────────
exports.bitgetTest = functions.https.onRequest((req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });

  const { apiKey, apiSecret, apiPass } = req.body || {};
  if (!apiKey || !apiSecret || !apiPass)
    return res.status(400).json({ error: "Faltan credenciales" });

  bitgetRequest(apiKey, apiSecret, apiPass, "GET", "/api/v2/spot/account/info")
    .then((data) => res.json(data))
    .catch((e) => res.status(500).json({ error: e.message }));
});

// ── Función: sincronizar PnL ──────────────────────────────────────────────────
exports.bitgetSync = functions.https.onRequest((req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });

  const { apiKey, apiSecret, apiPass, path: customPath } = req.body || {};
  if (!apiKey || !apiSecret || !apiPass)
    return res.status(400).json({ error: "Faltan credenciales" });

  // Permite un path personalizado, con fallback al historial de futuros
  const path = customPath || "/api/v2/mix/account/bill?productType=USDT-FUTURES&limit=50";

  bitgetRequest(apiKey, apiSecret, apiPass, "GET", path)
    .then((data) => res.json(data))
    .catch((e) => res.status(500).json({ error: e.message }));
});
