export async function onRequest({ request, env }) {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Content-Type": "application/json; charset=utf-8"
  };
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (!env.DB) return Response.json({ error: "D1_NOT_CONFIGURED" }, { status: 503, headers: cors });

  if (request.method === "POST") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!env.DEVICE_TOKEN || token !== env.DEVICE_TOKEN) {
      return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers: cors });
    }
    let data;
    try { data = await request.json(); } catch {
      return Response.json({ error: "INVALID_JSON" }, { status: 400, headers: cors });
    }
    const allowed = ["gas", "light", "motion", "humidity", "identity", "temperature"];
    const row = {};
    for (const key of allowed) {
      if (data[key] !== undefined) row[key] = data[key];
    }
    if (!Object.keys(row).length) {
      return Response.json({ error: "NO_SENSOR_FIELDS" }, { status: 400, headers: cors });
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO telemetry (created_at, gas, light, motion, humidity, identity, temperature, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      now,
      row.gas ?? null,
      row.light ?? null,
      row.motion ?? null,
      row.humidity ?? null,
      row.identity ?? null,
      row.temperature ?? null,
      JSON.stringify(data)
    ).run();
    return Response.json({ ok: true, received_at: now }, { headers: cors });
  }

  if (request.method === "GET") {
    const latest = await env.DB.prepare(
      "SELECT id, created_at, gas, light, motion, humidity, identity, temperature FROM telemetry ORDER BY id DESC LIMIT 1"
    ).first();
    const history = await env.DB.prepare(
      "SELECT created_at, gas, light, motion, humidity, temperature FROM telemetry ORDER BY id DESC LIMIT 30"
    ).all();
    return Response.json({ online: !!latest, latest, history: history.results || [] }, { headers: cors });
  }
  return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers: cors });
}