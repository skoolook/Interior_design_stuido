/** Automations that wait for time to pass: quiet leads, late prices, permits running out, late payments. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production") (await import("./lib/rush")).keepStanding();
  if (!process.env.DATABASE_URL) return;
  const { sweepAll } = await import("./lib/automation-service");
  const { movesAll } = await import("./lib/move-service");
  const { supplyAll } = await import("./lib/supply-service");
  const { storeAll } = await import("./lib/stock-service");
  const { rateAll } = await import("./lib/vendor-rating-service");
  const { autopilotAll } = await import("./lib/autopilot");
  const { renewDemo } = await import("./lib/demo");
  const { assist } = await import("./lib/assistant-service");
  let busy = false;
  const go = () => {
    if (busy) return;
    busy = true;
    sweepAll()
      .then(movesAll)
      // The store first, so that nothing on the shelf is asked for.
      .then(storeAll)
      // Who is preferred is settled before anybody is asked for a price.
      .then(rateAll)
      .then(autopilotAll)
      .then(supplyAll)
      .then(() => renewDemo())
      .catch((e) => console.error("Automations failed:", e instanceof Error ? e.message : e))
      .finally(() => (busy = false));
  };
  // Reminders have to be on the minute.
  let late = false;
  const tick = () => {
    if (late) return;
    late = true;
    assist().catch((e) => console.error("Reminders failed:", e instanceof Error ? e.message : e)).finally(() => (late = false));
  };
  setInterval(tick, 20_000).unref();
  setTimeout(go, 20_000).unref();
  setInterval(go, 10 * 60_000).unref();
}
