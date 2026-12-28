/**
 * Permits and approvals a fit-out usually needs in the Gulf, and what to gather
 * for each. A starting list only: the authority and the building decide what they
 * ask for, and fire systems are drawn and submitted by a licensed company.
 * No database, so it can be unit-tested.
 */
import type { ProjectType } from "@/db/schema";
import { SAFETY_DOC } from "./safety";

export const APPROVAL_STATUS = ["todo", "preparing", "submitted", "changes", "approved", "not_needed"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUS)[number];
export const APPROVAL_LABEL: Record<ApprovalStatus, string> = { todo: "Not started", preparing: "Preparing", submitted: "Submitted", changes: "Changes asked for", approved: "Approved", not_needed: "Not needed" };

export const STAGES = ["start", "handover"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_TITLE: Record<Stage, string> = { start: "Before work starts", handover: "Before handover" };

type Authorities = { label: string; fire: string; building: string; power: string; health: string };
export const PLACES = {
  dubai: { label: "Dubai, mainland", fire: "Dubai Civil Defence", building: "Dubai Municipality", power: "DEWA", health: "Dubai Municipality, food safety" },
  dubai_dda: { label: "Dubai, DDA area", fire: "Dubai Civil Defence", building: "Dubai Development Authority", power: "DEWA", health: "Dubai Municipality, food safety" },
  dubai_trakhees: { label: "Dubai, Trakhees area", fire: "Trakhees and Dubai Civil Defence", building: "Trakhees", power: "DEWA", health: "Trakhees" },
  dubai_freezone: { label: "Dubai, other free zone", fire: "Dubai Civil Defence", building: "Free zone authority", power: "DEWA", health: "Dubai Municipality, food safety" },
  abu_dhabi: { label: "Abu Dhabi", fire: "Abu Dhabi Civil Defence Authority", building: "Department of Municipalities and Transport", power: "TAQA Distribution", health: "ADAFSA" },
  sharjah: { label: "Sharjah", fire: "Sharjah Civil Defence Authority", building: "Sharjah City Municipality", power: "SEWA", health: "Sharjah City Municipality, food safety" },
  north: { label: "Ajman, UAQ, RAK or Fujairah", fire: "Civil Defence", building: "Local municipality", power: "Etihad Water and Electricity", health: "Local municipality, food safety" },
  saudi: { label: "Saudi Arabia", fire: "Civil Defence", building: "Municipality", power: "Saudi Electricity Company", health: "Municipality, food safety" },
  qatar: { label: "Qatar", fire: "Qatar Civil Defence", building: "Municipality", power: "Kahramaa", health: "Ministry of Public Health" },
  kuwait: { label: "Kuwait", fire: "Kuwait Fire Force", building: "Kuwait Municipality", power: "Ministry of Electricity and Water", health: "Public Authority for Food and Nutrition" },
  bahrain: { label: "Bahrain", fire: "Civil Defence", building: "Municipality", power: "Electricity and Water Authority", health: "Ministry of Health" },
  oman: { label: "Oman", fire: "Civil Defence and Ambulance Authority", building: "Municipality", power: "Nama", health: "Municipality, food safety" },
} as const satisfies Record<string, Authorities>;
export type Place = keyof typeof PLACES;

export type Doc = { name: string; done: boolean };
export type ApprovalSeed = { name: string; authority: string; stage: Stage; docs: Doc[] };

/** The usual list for a kind of job in a place. */
export function usualApprovals(place: Place, type: ProjectType): ApprovalSeed[] {
  const a = PLACES[place];
  const home = type === "villa" || type === "apartment";
  const food = type === "f_and_b" || type === "hospitality";
  const out: ApprovalSeed[] = [];
  const add = (stage: Stage, name: string, authority: string, docs: (string | false)[]) => out.push({ stage, name, authority, docs: docs.filter((d): d is string => !!d).map((d) => ({ name: d, done: false })) });

  add("start", home ? "Owner or community permission" : "Landlord or building permission", home ? "Community or building management" : "Landlord or building management", ["Signed layout", home ? "Title deed or tenancy contract" : "Lease and trade licence", "Contractor licence and insurance", SAFETY_DOC, !home && "Building fit-out guidelines"]);
  add("start", "Fire and life safety drawings", a.fire, [
    "Layout with exits and escape routes", "Reflected ceiling plan", "Smoke detectors and alarm layout", "Sprinkler layout", "Emergency lights and exit signs", "Extinguishers and hose reels", !home && "Number of people and use of each room",
    food && "Kitchen hood fire suppression", food && "Gas layout and leak detection", "Licence of the approved fire company",
  ]);
  add("start", "Fire certificates for finishes", a.fire, ["Wall panels and cladding", "Ceilings and acoustic panels", "Fire-rated doors and partitions", "Curtains and upholstery"]);
  add("start", home ? "Permit for changes inside the home" : "Fit-out permit", a.building, ["Existing and new layout", "Partition and ceiling details", "Electrical, AC and plumbing drawings", "Letter of no objection from the building", "Contractor licence"]);
  if (!home) add("start", "Electrical load", a.power, ["Load schedule", "Single-line diagram"]);
  if (food) add("start", "Food premises layout", a.health, ["Kitchen and equipment layout", "Sinks, drainage and grease trap", "Extract and ventilation"]);
  if (["retail", "f_and_b", "hospitality"].includes(type)) add("start", "Shop sign", a.building, ["Sign drawing with sizes", "Trade licence", "Letter of no objection from the building"]);
  add("handover", "Fire systems tested", a.fire, ["Alarm test report", "Sprinkler pressure test", "Emergency light test", !home && "Maintenance contract", food && "Hood suppression test"]);
  add("handover", "Fire safety completion certificate", a.fire, ["Approved fire drawings", "Test reports", "Material certificates", "As-built drawings"]);
  if (!home) add("handover", "Fit-out completion certificate", a.building, ["Fire safety completion certificate", "As-built drawings", "Photos of the finished work", "Approved load schedule"]);
  add("handover", "Building sign-off", home ? "Community or building management" : "Landlord or building management", ["Snag list closed", "Deposit refund request"]);
  return out;
}

export type ApprovalLike = { status: ApprovalStatus; stage: Stage; expiresOn: string | null };
/** Where a job stands: what is open, what ran out, and whether work may start. */
export function approvalHealth(rows: ApprovalLike[], today: string) {
  const live = rows.filter((r) => r.status !== "not_needed");
  const expired = live.filter((r) => r.status === "approved" && r.expiresOn && r.expiresOn < today);
  const done = live.filter((r) => r.status === "approved" && !expired.includes(r));
  const open = (stage: Stage) => live.filter((r) => r.stage === stage && !done.includes(r)).length;
  return { total: live.length, done: done.length, expired: expired.length, changes: live.filter((r) => r.status === "changes").length, submitted: live.filter((r) => r.status === "submitted").length, toStart: open("start"), toHandover: open("handover") };
}

/** Categories whose products are usually asked for a fire test certificate. */
export const NEEDS_FIRE_CERT = ["Wall panels", "Acoustic and privacy", "Curtains and blinds", "Doors", "Walls and ceilings", "Fire safety", "Restaurant and café", "Sofas"];

// Files --------------------------------------------------------------------------

export const DESIGN_KINDS = ["model", "drawing", "fire_drawing", "fire_certificate", "approval", "data_sheet", "test_report", "mill_certificate", "conformity", "warranty", "photo", "other"] as const;
export type DesignKind = (typeof DESIGN_KINDS)[number];
export const DESIGN_KIND_LABEL: Record<DesignKind, string> = {
  model: "3D model", drawing: "Drawing", fire_drawing: "Fire safety drawing", fire_certificate: "Fire certificate", approval: "Permit or approval", data_sheet: "Data sheet", test_report: "Test report", mill_certificate: "Mill certificate (MTC)", conformity: "Certificate of conformity", warranty: "Warranty letter", photo: "Photo", other: "Other",
};
export const MAX_DESIGN_BYTES = 25 * 1024 * 1024;
export const DESIGN_ACCEPT = ".glb,.gltf,.obj,.stl,.3ds,.fbx,.skp,.step,.stp,.ifc,.rvt,.dwg,.dxf,.pdf,.jpg,.jpeg,.png,.webp,.zip,.docx,.xlsx";

const starts = (data: Uint8Array, text: string) => [...text].every((c, i) => data[i] === c.charCodeAt(0));
const head = (data: Uint8Array) => String.fromCharCode(...data.subarray(0, 2_000));
const plain = (data: Uint8Array) => !data.subarray(0, 2_000).includes(0);
/** What the first bytes of each kind of file look like. */
const CHECK: Record<string, (d: Uint8Array) => boolean> = {
  glb: (d) => starts(d, "glTF"), gltf: (d) => plain(d) && /^\s*\{/.test(head(d)), obj: (d) => plain(d) && /^(#|v |o |g |mtllib)/m.test(head(d)), stl: (d) => d.length >= 84,
  "3ds": (d) => d[0] === 0x4d && d[1] === 0x4d, fbx: (d) => starts(d, "Kaydara FBX") || starts(d, ";"), skp: (d) => head(d).replace(/\0/g, "").includes("SketchUp"),
  step: (d) => starts(d, "ISO-10303-21"), stp: (d) => starts(d, "ISO-10303-21"), ifc: (d) => starts(d, "ISO-10303-21"), rvt: (d) => d[0] === 0xd0 && d[1] === 0xcf, dwg: (d) => starts(d, "AC1"), dxf: (d) => starts(d, "AutoCAD Binary DXF") || (plain(d) && /SECTION/.test(head(d))),
  zip: (d) => starts(d, "PK"), docx: (d) => starts(d, "PK"), xlsx: (d) => starts(d, "PK"),
};
export const extension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
/** The kind of file, if the content is what the name says. PDFs and pictures are recognised by content alone. */
export const isDesignFile = (name: string, data: Uint8Array) => CHECK[extension(name)]?.(data) ?? false;
/** Files the 3D viewer can open. */
export const opensIn3d = (name: string) => ["glb", "stl", "obj"].includes(extension(name));
