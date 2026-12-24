export const DEMO_EMAIL = "demo@fitwise.example";
export const SAMPLE_DOMAIN = "@demo.fitwise.example";
export const DEMO_LIMIT = "This is switched off in the shared demo. Create your own studio to use it.";
/** The shared demo's owner, or one of its sample people. */
export const isDemo = (email: string) => email === DEMO_EMAIL || email.endsWith(SAMPLE_DOMAIN);
/** The demo is offered only where a password has been set for it. */
export const demoOn = () => (process.env.DEMO_PASSWORD ?? "").length >= 12;
