const ALLOWED_DEVICES = ["fan", "light"];
const TIME_ZONE = "Asia/Ho_Chi_Minh";

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" } });
}

function authorized(request, env) {
  const token = request.headers.get("X-Control-Token") || "";
  return Boolean(env.CONTROL_TOKEN && token && token === env.CONTROL_TOKEN);
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "same-origin", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Control-Token" } });
  if (!["GET", "POST", "DELETE"].includes(request.method)) return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  if (!env.DB) return json({ error: "D1_NOT_CONFIGURED" }, 503);
  if (!authorized(request, env)) return json({ error: "UNAUTHORIZED" }, 401);

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id, device, state, run_at, repeat, status, created_at, last_triggered_at, last_command_id FROM schedules WHERE status = 'active' ORDER BY run_at ASC LIMIT 50"
    ).all();
    return json({ schedules: result.results || [], time_zone: TIME_ZONE });
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }

  if (request.method === "DELETE") {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "INVALID_SCHEDULE_ID" }, 400);
    const result = await env.DB.prepare("UPDATE schedules SET status = 'cancelled' WHERE id = ? AND status = 'active'").bind(id).run();
    return json({ ok: Number(result.meta?.changes || 0) > 0, id });
  }

  if (!ALLOWED_DEVICES.includes(body.device) || typeof body.state !== "boolean") return json({ error: "DEVICE_NOT_ALLOWED" }, 400);
  const timestamp = Date.parse(body.run_at);
  const now = Date.now();
  if (typeof body.run_at !== "string" || !/(Z|[+-]\\d{2}:\\d{2})$/i.test(body.run_at) || !Number.isFinite(timestamp)) return json({ error: "INVALID_RUN_AT" }, 400);
  if (timestamp < now + 30000) return json({ error: "SCHEDULE_TOO_SOON" }, 400);
  if (timestamp > now + 30 * 24 * 60 * 60 * 1000) return json({ error: "SCHEDULE_TOO_FAR" }, 400);
  const repeat = body.repeat === "daily" ? "daily" : body.repeat === "none" || body.repeat == null ? "none" : null;
  if (!repeat) return json({ error: "INVALID_REPEAT" }, 400);
  const runAt = new Date(timestamp).toISOString();
  const createdAt = new Date(now).toISOString();
  const result = await env.DB.prepare(
    "INSERT INTO schedules (device, state, run_at, repeat, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)"
  ).bind(body.device, body.state ? 1 : 0, runAt, repeat, createdAt).run();
  return json({ ok: true, schedule: { id: result.meta.last_row_id, device: body.device, state: body.state, run_at: runAt, repeat, status: "active" } }, 201);
}
