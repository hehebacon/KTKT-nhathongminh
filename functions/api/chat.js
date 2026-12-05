const MODEL = "@hf/nousresearch/hermes-2-pro-mistral-7b";
const ALLOWED_DEVICES = ["fan", "light"];
const AUTO_DEVICES = ["fan", "light"]; // Explicitly low-risk devices that may be auto-controlled by policy
const MAX_AGENT_ROUNDS = 4;
const MAX_TOOL_CALLS = 6;
const AUTO_CONTROL_ENABLED = true; // User-configurable policy; only allowlisted devices can use it

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" } });
}

function authorized(request, env) {
  const token = request.headers.get("X-Control-Token") || "";
  return Boolean(env.CONTROL_TOKEN && token && token === env.CONTROL_TOKEN);
}

async function getHomeStatus(env) {
  const latest = await env.DB.prepare("SELECT created_at, gas, light, motion, humidity, identity, temperature FROM telemetry ORDER BY id DESC LIMIT 1").first();
  const recentCommands = await env.DB.prepare("SELECT id, device, state, created_at, status FROM commands ORDER BY id DESC LIMIT 8").all();
  let telemetryAgeSeconds = null;
  if (latest?.created_at) {
    const parsed = Date.parse(latest.created_at);
    if (Number.isFinite(parsed)) telemetryAgeSeconds = Math.max(0, Math.round((Date.now() - parsed) / 1000));
  }
  return {
    telemetry: latest || null,
    telemetryAgeSeconds,
    recentCommands: recentCommands.results || [],
    deviceFeedback: "Chưa có telemetry phản hồi trạng thái thực tế của relay/thiết bị. Bản ghi lệnh chỉ cho biết lệnh đã được xếp/gửi, không chứng minh thiết bị đã bật hoặc tắt.",
    homeStatus: !latest ? "unknown_no_telemetry" : telemetryAgeSeconds !== null && telemetryAgeSeconds > 120 ? "stale_telemetry" : "telemetry_received"
  };
}

async function getSensorHistory(env, limit) {
  const safeLimit = Math.max(1, Math.min(20, Number.isInteger(limit) ? limit : 10));
  const result = await env.DB.prepare("SELECT created_at, gas, light, motion, humidity, identity, temperature FROM telemetry ORDER BY id DESC LIMIT ?").bind(safeLimit).all();
  return { readings: result.results || [], count: (result.results || []).length };
}

async function getCommandStatus(env) {
  const result = await env.DB.prepare("SELECT id, device, state, created_at, status FROM commands ORDER BY id DESC LIMIT 15").all();
  return { commands: result.results || [], note: "status=pending là đang chờ ESP32 lấy lệnh; status=sent chỉ xác nhận ESP32 đã lấy lệnh, không xác nhận phần cứng đã thực thi." };
}

async function enqueueDeviceCommand(env, device, state) {
  if (!ALLOWED_DEVICES.includes(device) || typeof state !== "boolean") throw new Error("DEVICE_NOT_ALLOWED");
  const now = new Date().toISOString();
  const result = await env.DB.prepare("INSERT INTO commands (device, state, created_at, status) VALUES (?, ?, ?, 'pending')").bind(device, state ? 1 : 0, now).run();
  return { command_id: result.meta.last_row_id, device, state, created_at: now };
}

const tools = [
  { name: "get_home_status", description: "Đọc tình trạng tổng quan ngôi nhà: dữ liệu cảm biến mới nhất, độ mới dữ liệu và các lệnh gần đây. Dùng khi người dùng hỏi nhà đang thế nào, kiểm tra toàn bộ nhà hoặc cần ngữ cảnh trước khi tư vấn.", parameters: { type: "object", properties: {}, required: [] } },
  { name: "get_sensor_history", description: "Đọc lịch sử cảm biến gần đây để phân tích xu hướng nhiệt độ, độ ẩm, ánh sáng, gas và chuyển động. limit tối đa 20.", parameters: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 20 } }, required: [] } },
  { name: "get_command_status", description: "Đọc hàng đợi và lịch sử lệnh điều khiển để biết lệnh đang chờ hay ESP32 đã lấy lệnh.", parameters: { type: "object", properties: {}, required: [] } },
  { name: "set_device", description: "Bật hoặc tắt thiết bị demo rủi ro thấp. Chỉ hỗ trợ quạt (fan) và đèn (light); lệnh được đưa vào hàng đợi ESP32, không đồng nghĩa phần cứng đã thực thi.", parameters: { type: "object", properties: { device: { type: "string", enum: ["fan", "light"] }, state: { type: "boolean" } }, required: ["device", "state"] } },
  { name: "navigate_page", description: "Chuyển trang giao diện theo yêu cầu người dùng. Chỉ hỗ trợ devices, sensors, activity, settings.", parameters: { type: "object", properties: { page: { type: "string", enum: ["devices", "sensors", "activity", "settings"] } }, required: ["page"] } },
  { name: "refresh_data", description: "Yêu cầu giao diện tải lại dữ liệu cảm biến mới nhất.", parameters: { type: "object", properties: {}, required: [] } },
  { name: "get_ui_state", description: "Đọc trạng thái giao diện hiện tại do trình duyệt gửi lên, gồm trang đang mở và trạng thái giọng đọc AI.", parameters: { type: "object", properties: {}, required: [] } },
  { name: "set_voice_output", description: "Bật hoặc tắt chức năng đọc câu trả lời bằng giọng nói của AI.", parameters: { type: "object", properties: { enabled: { type: "boolean" } }, required: ["enabled"] } },
  { name: "set_voice_rate", description: "Điều chỉnh tốc độ đọc giọng nói của AI trong khoảng 0.7 đến 1.3; 1 là tốc độ bình thường.", parameters: { type: "object", properties: { rate: { type: "number", minimum: 0.7, maximum: 1.3 } }, required: ["rate"] } },
  { name: "set_elder_mode", description: "Bật hoặc tắt chế độ hỗ trợ người lớn tuổi: chữ lớn, giao diện dễ đọc, hướng dẫn từng bước và giọng đọc chậm.", parameters: { type: "object", properties: { enabled: { type: "boolean" } }, required: ["enabled"] } }
];

const SYSTEM_PROMPT = [
  "Bạn là Smart Home Agent, trợ lý quản gia AI cho hệ thống Nhà Thông Minh. Trả lời tiếng Việt tự nhiên, chủ động, dễ hiểu.",
  "Bạn có thể tự chọn và gọi nhiều công cụ đọc dữ liệu trong cùng một lượt. Khi người dùng hỏi tình trạng nhà, hãy gọi get_home_status; khi cần đánh giá xu hướng hãy gọi get_sensor_history; khi hỏi lệnh thiết bị hãy gọi get_command_status. Không hỏi người dùng cung cấp dữ liệu đã có trong hệ thống.",
  "Hãy phân tích dữ liệu thực tế, chú ý thời điểm cập nhật và cảnh báo dữ liệu cũ/thiếu. Phân biệt dữ liệu cảm biến, lệnh đã xếp hàng, lệnh ESP32 đã lấy và trạng thái phần cứng thực tế. Không được tuyên bố thiết bị đang bật/tắt nếu chưa có cảm biến phản hồi trạng thái thiết bị.",
  "Bạn có thể thao tác giao diện qua công cụ: navigate_page để chuyển trang, refresh_data để làm mới cảm biến, get_ui_state để đọc trạng thái giao diện, set_voice_output để bật/tắt giọng đọc và set_voice_rate để chỉnh tốc độ đọc từ 0.7 đến 1.3. Chỉ gọi khi người dùng yêu cầu hoặc thao tác đó hữu ích rõ ràng.",
  "Chế độ hỗ trợ người lớn tuổi là mặc định của giao diện. Hãy luôn nói tiếng Việt đơn giản, lịch sự, kiên nhẫn; hướng dẫn mỗi lần 1-3 bước ngắn, tránh thuật ngữ và giải thích từ khó. Nếu uiState.elderMode=false thì người dùng đã chủ động tắt chế độ này, nhưng vẫn phải giao tiếp rõ ràng và an toàn. Không chẩn đoán bệnh hoặc thay thế bác sĩ. Với tình huống khẩn cấp, khuyên liên hệ người thân hoặc dịch vụ cấp cứu địa phương; không tuyên bố đã gọi giúp.",
  "Có thể gọi set_device để bật/tắt quạt hoặc đèn. Với fan/light trong allowlist và AUTO_CONTROL_ENABLED, có thể tự xếp lệnh khi ý định người dùng rõ ràng; nói chính xác lệnh đã được xếp hàng, không được nói phần cứng đã bật/tắt nếu chưa có phản hồi ESP32. Nếu ý định mơ hồ, hỏi lại một câu thân thiện.",
  "Không được điều khiển cửa/khóa, van gas, máy bơm, thiết bị nhiệt, thiết bị điện công suất lớn hoặc GPIO tùy ý. Không được đưa ra hướng dẫn vô hiệu hóa bảo vệ an toàn. Khi phát hiện dấu hiệu gas bất thường, khuyên mọi người tránh nguồn lửa/công tắc điện và liên hệ người lớn/dịch vụ khẩn cấp phù hợp; không tự vận hành van.",
  "Không bịa dữ liệu. Nếu không có dữ liệu hoặc dữ liệu quá cũ, nói rõ giới hạn. Token, API key và thông tin xác thực là bí mật; không yêu cầu người dùng gửi chúng trong hội thoại."
].join("\n");

function parseArguments(call) {
  let args = call?.arguments ?? call?.function?.arguments ?? {};
  if (typeof args === "string") { try { args = JSON.parse(args); } catch { return null; } }
  return args && typeof args === "object" && !Array.isArray(args) ? args : null;
}

function toolName(call) { return call?.name || call?.function?.name || ""; }
function toolCallId(call, index) { return call?.id || ("agent-tool-" + index); }
function assistantToolMessage(calls, content) { return { role: "assistant", content: content || "", tool_calls: calls }; }

async function runReadTool(env, name, args, uiState) {
  if (name === "get_home_status") return await getHomeStatus(env);
  if (name === "get_sensor_history") return await getSensorHistory(env, args.limit);
  if (name === "get_command_status") return await getCommandStatus(env);
  if (name === "get_ui_state") return uiState;
  throw new Error("TOOL_NOT_ALLOWED");
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "same-origin", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, X-Control-Token" } });
  if (request.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  if (!env.DB) return json({ error: "D1_NOT_CONFIGURED" }, 503);
  if (!env.AI || typeof env.AI.run !== "function") return json({ error: "WORKERS_AI_NOT_CONFIGURED" }, 503);
  if (!authorized(request, env)) return json({ error: "UNAUTHORIZED" }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }

  if (body.confirmAction) {
    const { device, state } = body.confirmAction;
    if (!ALLOWED_DEVICES.includes(device) || typeof state !== "boolean") return json({ error: "DEVICE_NOT_ALLOWED" }, 400);
    try { return json({ ok: true, queued: await enqueueDeviceCommand(env, device, state) }); }
    catch { return json({ error: "COMMAND_QUEUE_FAILED" }, 500); }
  }

  const incoming = Array.isArray(body.messages) ? body.messages : [];
  const messages = incoming.slice(-12).map(m => {
    if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") return null;
    return { role: m.role, content: m.content.slice(0, 600) };
  }).filter(Boolean);
  if (!messages.length || messages[messages.length - 1].role !== "user") return json({ error: "INVALID_MESSAGES" }, 400);
  if (messages.reduce((n, m) => n + m.content.length, 0) > 5000) return json({ error: "MESSAGE_LIMIT_EXCEEDED" }, 413);

  const rawUiState = body.uiState && typeof body.uiState === "object" ? body.uiState : {};
  const uiState = {
    currentPage: ["devices", "sensors", "activity", "settings"].includes(rawUiState.currentPage) ? rawUiState.currentPage : "unknown",
    voiceOutputEnabled: typeof rawUiState.voiceOutputEnabled === "boolean" ? rawUiState.voiceOutputEnabled : null,
    elderMode: rawUiState.elderMode !== false
  };
  const agentMessages = [{ role: "system", content: SYSTEM_PROMPT }, ...messages];
  let totalCalls = 0;
  let pendingAction = null;
  const uiActions = [];
  for (let round = 0; round < MAX_AGENT_ROUNDS; round++) {
    let result;
    try { result = await env.AI.run(MODEL, { messages: agentMessages, tools, tool_choice: "auto", max_tokens: 500 }); }
    catch (error) { return json({ error: "AI_INFERENCE_FAILED", detail: String(error?.message || error).slice(0, 180) }, 502); }

    const calls = Array.isArray(result?.tool_calls) ? result.tool_calls : (Array.isArray(result?.choices?.[0]?.message?.tool_calls) ? result.choices[0].message.tool_calls : []);
    const answer = result?.response || result?.result || result?.output_text || result?.choices?.[0]?.message?.content || "";
    if (!calls.length) return json({ reply: String(answer || "Mình chưa tạo được câu trả lời. Bro thử hỏi lại nhé.").slice(0, 2500), pendingAction, uiActions, agent: true, rounds: round + 1, toolsUsed: totalCalls });
    totalCalls += calls.length;
    if (totalCalls > MAX_TOOL_CALLS) return json({ reply: "Mình đã chạm giới hạn số lần truy vấn trong một lượt. Bro chia nhỏ yêu cầu giúp mình nhé.", agent: true, toolsUsed: totalCalls });

    const actionCalls = calls.filter(call => toolName(call) === "set_device");
    if (actionCalls.length > 1 || (actionCalls.length && pendingAction)) {
      return json({ reply: "Mình phát hiện nhiều thao tác điều khiển cùng lúc nên đã dừng để tránh nhầm lẫn. Bro yêu cầu từng thao tác nhé.", agent: true });
    }

    agentMessages.push(assistantToolMessage(calls, answer));
    for (let i = 0; i < calls.length; i++) {
      const call = calls[i];
      const name = toolName(call);
      const args = parseArguments(call);
      let output;
      try {
        if (!args) throw new Error("INVALID_ARGUMENTS");
        if (name === "set_device") {
          if (!ALLOWED_DEVICES.includes(args.device) || typeof args.state !== "boolean") throw new Error("DEVICE_NOT_ALLOWED");
          const label = args.device === "fan" ? "quạt" : "đèn";
          if (AUTO_CONTROL_ENABLED && AUTO_DEVICES.includes(args.device)) {
            const queued = await enqueueDeviceCommand(env, args.device, args.state);
            uiActions.push({ type: "device_state", device: args.device, state: args.state, commandId: queued.command_id });
            output = { queued, note: "Lệnh đã được xếp hàng. Chưa có xác nhận trạng thái vật lý từ ESP32." };
          } else {
            pendingAction = { device: args.device, state: args.state, label };
            output = { requires_confirmation: true, proposed_action: (args.state ? "BẬT " : "TẮT ") + label, note: "Chưa thực hiện. Cần người dùng xác nhận." };
          }
        } else if (name === "navigate_page") {
          const pages = ["devices", "sensors", "activity", "settings"];
          if (!pages.includes(args.page)) throw new Error("PAGE_NOT_ALLOWED");
          uiActions.push({ type: "navigate_page", page: args.page });
          output = { ok: true, page: args.page, note: "Đã gửi yêu cầu chuyển trang cho giao diện." };
        } else if (name === "refresh_data") {
          uiActions.push({ type: "refresh_data" });
          output = { ok: true, note: "Đã gửi yêu cầu làm mới dữ liệu cho giao diện." };
        } else if (name === "set_voice_output") {
          if (typeof args.enabled !== "boolean") throw new Error("INVALID_ARGUMENTS");
          uiActions.push({ type: "voice_output", enabled: args.enabled });
          output = { ok: true, enabled: args.enabled };
        } else if (name === "set_voice_rate") {
          const rate = Number(args.rate);
          if (!Number.isFinite(rate) || rate < 0.7 || rate > 1.3) throw new Error("VOICE_RATE_OUT_OF_RANGE");
          uiActions.push({ type: "voice_rate", rate });
          output = { ok: true, rate, note: "Đã yêu cầu giao diện cập nhật tốc độ đọc." };
        } else if (name === "set_elder_mode") {
          if (typeof args.enabled !== "boolean") throw new Error("INVALID_ARGUMENTS");
          uiActions.push({ type: "elder_mode", enabled: args.enabled });
          output = { ok: true, enabled: args.enabled };
        } else {
          output = await runReadTool(env, name, args, uiState);
        }
      } catch (error) { output = { error: String(error?.message || error) }; }
      agentMessages.push({ role: "tool", tool_call_id: toolCallId(call, i), name, content: JSON.stringify(output) });
    }
  }
  return json({ reply: "Mình đã thu thập dữ liệu nhưng chưa hoàn tất phần phân tích. Bro thử hỏi cụ thể hơn nhé.", pendingAction, agent: true, rounds: MAX_AGENT_ROUNDS, toolsUsed: totalCalls });
}
