export const DEMO_EMAIL = "demo@fitwise.example";
export const DEMO_LIMIT = "This is switched off in the shared demo. Create your own studio to use it.";
export const isDemo = (email: string) => email === DEMO_EMAIL;
/** The demo is offered only where a password has been set for it. */
export const demoOn = () => (process.env.DEMO_PASSWORD ?? "").length >= 12;
