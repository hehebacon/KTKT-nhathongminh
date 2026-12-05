const MODEL = "@hf/nousresearch/hermes-2-pro-mistral-7b";
const ALLOWED_DEVICES = ["fan", "light"]; // Low-risk demo devices only. Door/pump are deliberately excluded.

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function authorized(request, env) {
  const token = request.headers.get("X-Control-Token") || "";
  return Boolean(env.CONTROL_TOKEN && token && token === env.CONTROL_TOKEN);
}

async function getLatestTelemetry(env) {
  return await env.DB.prepare(
    "SELECT created_at, gas, light, motion, humidity, identity, temperature FROM telemetry ORDER BY id DESC LIMIT 1"
  ).first();
}

async function enqueueDeviceCommand(env, device, state) {
  if (!ALLOWED_DEVICES.includes(device) || typeof state !== "boolean") {
    throw new Error("DEVICE_NOT_ALLOWED");
  }
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "INSERT INTO commands (device, state, created_at, status) VALUES (?, ?, ?, 'pending')"
  ).bind(device, state ? 1 : 0, now).run();
  return { command_id: result.meta.last_row_id, device, state, created_at: now };
}

const tools = [
  {
    name: "get_sensor_data",
    description: "Read the latest smart-home sensor values from the database. Use this when the user asks about the home environment or sensor status.",
    parameters: { type: "object", properties: {}, required: [] }
  },
  {
    name: "set_device",
    description: "Request switching a supported low-risk demo device. Only fan and light are supported. This tool never controls doors, locks, gas valves, heaters, or pumps. A human confirmation is required before the command is queued.",
    parameters: {
      type: "object",
      properties: {
        device: { type: "string", enum: ["fan", "light"], description: "Supported device identifier" },
        state: { type: "boolean", description: "true means on, false means off" }
      },
      required: ["device", "state"]
    }
  }
];

const SYSTEM_PROMPT = `Bạn là trợ lý AI cho hệ thống Nhà Thông Minh. Trả lời bằng tiếng Việt, ngắn gọn, thân thiện.
Bạn có thể dùng get_sensor_data để đọc dữ liệu cảm biến và set_device để đề xuất bật/tắt quạt hoặc đèn.
Không được nói đã thực hiện lệnh khi backend chưa xác nhận. Khi có yêu cầu điều khiển, hãy gọi set_device; giao diện sẽ yêu cầu người dùng xác nhận trước khi xếp lệnh.
Không được điều khiển hoặc hướng dẫn điều khiển cửa/khóa, van gas, máy bơm, thiết bị nhiệt hay thiết bị điện công suất lớn. Không được tự suy đoán dữ liệu cảm biến; hãy gọi công cụ đọc dữ liệu.
Token, API key và thông tin xác thực là bí mật; không yêu cầu người dùng cung cấp chúng trong hội thoại.`;

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: {
      "Access-Control-Allow-Origin": "same-origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Control-Token"
    }});
  }
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  if (!env.DB) return json({ error: "D1_NOT_CONFIGURED" }, 503);
  if (!env.AI || typeof env.AI.run !== "function") return json({ error: "WORKERS_AI_NOT_CONFIGURED" }, 503);
  if (!authorized(request, env)) return json({ error: "UNAUTHORIZED" }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }

  // The confirmation path is deterministic and does not ask the model to re-interpret the action.
  if (body.confirmAction) {
    const { device, state } = body.confirmAction;
    if (!ALLOWED_DEVICES.includes(device) || typeof state !== "boolean") {
      return json({ error: "DEVICE_NOT_ALLOWED" }, 400);
    }
    try {
      const queued = await enqueueDeviceCommand(env, device, state);
      return json({ ok: true, queued });
    } catch {
      return json({ error: "COMMAND_QUEUE_FAILED" }, 500);
    }
  }

  const incoming = Array.isArray(body.messages) ? body.messages : [];
  const messages = incoming.slice(-12).map(m => {
    if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") return null;
    return { role: m.role, content: m.content.slice(0, 600) };
  }).filter(Boolean);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return json({ error: "INVALID_MESSAGES" }, 400);
  }
  if (messages.reduce((n, m) => n + m.content.length, 0) > 5000) {
    return json({ error: "MESSAGE_LIMIT_EXCEEDED" }, 413);
  }

  const promptMessages = [{ role: "system", content: SYSTEM_PROMPT }, ...messages];
  let result;
  try {
    result = await env.AI.run(MODEL, {
      messages: promptMessages,
      tools,
      tool_choice: "auto",
      max_tokens: 350
    });
  } catch (error) {
    return json({ error: "AI_INFERENCE_FAILED", detail: String(error?.message || error).slice(0, 180) }, 502);
  }

  const calls = Array.isArray(result?.tool_calls) ? result.tool_calls : [];
  if (!calls.length) {
    const reply = result?.response || result?.result || result?.output_text || "Mình chưa tạo được câu trả lời. Bro thử diễn đạt lại nhé.";
    return json({ reply: String(reply).slice(0, 2000) });
  }
  if (calls.length > 1) return json({ reply: "Mình chỉ xử lý một thao tác mỗi lần để dễ kiểm soát. Bro hãy yêu cầu từng việc nhé." });

  const call = calls[0];
  let args = call.arguments || {};
  if (typeof args === "string") {
    try { args = JSON.parse(args); } catch { return json({ reply: "Mình không đọc được tham số của thao tác đó." }); }
  }

  if (call.name === "get_sensor_data") {
    let latest;
    try { latest = await getLatestTelemetry(env); } catch { return json({ error: "SENSOR_READ_FAILED" }, 500); }
    const toolResult = latest || { message: "Chưa có dữ liệu cảm biến trong D1." };
    try {
      const final = await env.AI.run(MODEL, {
        messages: [
          ...promptMessages,
          { role: "assistant", content: "", tool_calls: calls },
          { role: "tool", tool_call_id: call.id || "sensor-read", name: call.name, content: JSON.stringify(toolResult) }
        ],
        tools,
        max_tokens: 350
      });
      return json({ reply: String(final?.response || "Đã đọc dữ liệu cảm biến.").slice(0, 2000), sensorData: latest || null });
    } catch {
      return json({ reply: latest ? "Mình đã đọc được dữ liệu cảm biến." : "Hiện chưa có dữ liệu cảm biến.", sensorData: latest || null });
    }
  }

  if (call.name === "set_device") {
    if (!ALLOWED_DEVICES.includes(args.device) || typeof args.state !== "boolean") {
      return json({ reply: "Thiết bị hoặc trạng thái này không nằm trong danh sách được phép điều khiển." });
    }
    const label = args.device === "fan" ? "quạt" : "đèn";
    return json({
      reply: `Bạn xác nhận ${args.state ? "BẬT" : "TẮT"} ${label} chứ?`,
      pendingAction: { device: args.device, state: args.state, label }
    });
  }

  return json({ reply: "Công cụ này không được hệ thống cho phép." });
}
