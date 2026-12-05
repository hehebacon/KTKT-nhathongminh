export async function onRequest({ request, env }) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Control-Token, Authorization",
    "Content-Type": "application/json; charset=utf-8"
  };
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (!env.DB) return Response.json({ error: "D1_NOT_CONFIGURED" }, { status: 503, headers });

  if (request.method === "POST") {
    const token = request.headers.get("X-Control-Token") || "";
    if (!env.CONTROL_TOKEN || token !== env.CONTROL_TOKEN) {
      return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
    }
    let body;
    try { body = await request.json(); } catch {
      return Response.json({ error: "INVALID_JSON" }, { status: 400, headers });
    }
    const devices = ["fan", "light"]; // Chỉ cho phép thiết bị demo rủi ro thấp.
    if (!devices.includes(body.device) || typeof body.state !== "boolean") {
      return Response.json({ error: "INVALID_COMMAND" }, { status: 400, headers });
    }
    const now = new Date().toISOString();
    const result = await env.DB.prepare(
      "INSERT INTO commands (device, state, created_at, status) VALUES (?, ?, ?, 'pending')"
    ).bind(body.device, body.state ? 1 : 0, now).run();
    return Response.json({ ok: true, command_id: result.meta.last_row_id, created_at: now }, { headers });
  }

  if (request.method === "GET") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!env.DEVICE_TOKEN || token !== env.DEVICE_TOKEN) {
      return Response.json({ error: "UNAUTHORIZED" }, { status: 401, headers });
    }
    const result = await env.DB.prepare(
      "SELECT id, device, state, created_at FROM commands WHERE status = 'pending' ORDER BY id ASC LIMIT 10"
    ).all();
    if (result.results?.length) {
      const ids = result.results.map(x => x.id);
      const placeholders = ids.map(() => "?").join(",");
      await env.DB.prepare(`UPDATE commands SET status = 'sent' WHERE id IN (${placeholders})`).bind(...ids).run();
    }
    return Response.json({ commands: result.results || [] }, { headers });
  }
  return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers });
}