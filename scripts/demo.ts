/** Prepares the demo studio with sample data. Does nothing unless DEMO_PASSWORD is set. */
import { freshDemoUser, setDemoPassword } from "@/lib/demo";
import { demoOn } from "@/lib/demo-account";

async function main() {
  if (!demoOn()) return console.log("No DEMO_PASSWORD, so no demo");
  await setDemoPassword(await freshDemoUser(true));
  console.log("Demo studio ready");
}

// A problem with sample data must never stop a release.
main()
  .catch((err) => console.error("Demo data was not created:", err))
  .finally(() => process.exit(0));
