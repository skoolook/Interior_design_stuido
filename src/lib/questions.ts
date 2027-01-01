/** Questions and material approvals for the client. No database, so it can be unit-tested. */
export type QuestionKind = "question" | "material";
export type QuestionStatus = "sent" | "answered" | "approved" | "declined" | "withdrawn";
export const KIND_SAYS: Record<QuestionKind, string> = { question: "Question", material: "Material to approve" };
export const QUESTION_SAYS: Record<QuestionStatus, string> = { sent: "Waiting for the client", answered: "Answered", approved: "Approved", declined: "Not this one", withdrawn: "Taken back" };

/** Which answers fit: a question gets words, a material a yes or a no. */
export function statusFor(kind: QuestionKind, accept: boolean, answer: string | null): QuestionStatus | string {
  if (kind === "material") return accept ? "approved" : "declined";
  return answer ? "answered" : "Please write your answer";
}

/** A tap on a plan, from the box it is drawn in to ten-thousandths of the floor. Outside the floor it goes to the nearest edge. */
export function toPin(tap: { x: number; y: number }, box: { x: number; y: number; w: number; h: number }) {
  const at = (v: number, from: number, size: number) => Math.min(10_000, Math.max(0, Math.round(((v - from) / size) * 10_000)));
  return { x: at(tap.x, box.x, box.w), y: at(tap.y, box.y, box.h) };
}
export const isPin = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000;
