/** Automations that wait for time to pass: quiet leads, late prices, permits running out, late payments. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const { sweepAll } = await import("./lib/automation-service");
  const { movesAll } = await import("./lib/move-service");
  const { autopilotAll } = await import("./lib/autopilot");
  let busy = false;
  const go = () => {
    if (busy) return;
    busy = true;
    sweepAll()
      .then(movesAll)
      .then(autopilotAll)
      .catch((e) => console.error("Automations failed:", e instanceof Error ? e.message : e))
      .finally(() => (busy = false));
  };
  setTimeout(go, 20_000).unref();
  setInterval(go, 10 * 60_000).unref();
}
