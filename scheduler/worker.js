const MAX_PER_TICK = 25;

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runDueSchedules(env));
  }
};

async function runDueSchedules(env) {
  if (!env.DB) throw new Error("D1 binding DB is missing");
  const now = new Date();
  const nowIso = now.toISOString();
  const due = await env.DB.prepare(
    "SELECT id, device, state, run_at, repeat FROM schedules WHERE status = 'active' AND run_at <= ? ORDER BY run_at ASC LIMIT ?"
  ).bind(nowIso, MAX_PER_TICK).all();

  for (const schedule of due.results || []) {
    const commandTime = new Date().toISOString();
    if (schedule.repeat === "daily") {
      let next = Date.parse(schedule.run_at) + 24 * 60 * 60 * 1000;
      while (next <= now.getTime()) next += 24 * 60 * 60 * 1000;
      const nextRun = new Date(next).toISOString();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO commands (device, state, created_at, status) SELECT device, state, ?, 'pending' FROM schedules WHERE id = ? AND status = 'active' AND run_at <= ?").bind(commandTime, schedule.id, nowIso),
        env.DB.prepare("UPDATE schedules SET run_at = ?, last_triggered_at = ?, last_command_id = (SELECT MAX(id) FROM commands) WHERE id = ? AND status = 'active' AND run_at <= ?").bind(nextRun, commandTime, schedule.id, nowIso)
      ]);
    } else {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO commands (device, state, created_at, status) SELECT device, state, ?, 'pending' FROM schedules WHERE id = ? AND status = 'active' AND run_at <= ?").bind(commandTime, schedule.id, nowIso),
        env.DB.prepare("UPDATE schedules SET status = 'completed', last_triggered_at = ?, last_command_id = (SELECT MAX(id) FROM commands) WHERE id = ? AND status = 'active' AND run_at <= ?").bind(commandTime, schedule.id, nowIso)
      ]);
    }
  }
}
