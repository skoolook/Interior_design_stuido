import { getJournal, readPeriod, studioByKey } from "@/lib/accounts-data";

const headers = { "Cache-Control": "no-store" };

/** Read-only journal for accounting software. See "Accounts" in the README. */
export async function GET(request: Request) {
  const key = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const studioId = key ? await studioByKey(key) : null;
  if (!studioId) return Response.json({ error: "Missing or unknown key" }, { status: 401, headers });
  const period = readPeriod(new URL(request.url).searchParams);
  if (!period) return Response.json({ error: "Use from and to as YYYY-MM-DD" }, { status: 400, headers });
  const lines = await getJournal(studioId, period);
  return Response.json(
    {
      currency: "AED",
      ...period,
      lines: lines.map(({ debitFils, creditFils, ...l }) => ({ ...l, debit: debitFils / 100, credit: creditFils / 100 })),
    },
    { headers },
  );
}
