import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { WORKTOP_THICKNESS, buildUnit, outline, place, worktops, type Item, type Partition, type Panel, type RoomData, type Unit, type Zone } from "@/lib/cabinet";
import type { Mat, Mats, Pattern } from "@/lib/materials";
import { WET, openings, swingOf } from "@/lib/openings";
import { handleStyle, tilingOf, type Part, type Parts, type Tiling } from "@/lib/parts";
import { SHAPES, legSlots, type Slot } from "@/lib/shapes";

/** Draws a room. Sizes come in millimetres and are drawn in metres. It only paints when something changed. */

export type ViewName = "corner" | "front" | "top" | "inside";
type Options = { selected: string | null; open: boolean; apart: boolean; evening: boolean; /** Full-height partitions. Otherwise they are cut low, to look into every room. */ tall?: boolean };
type Moving = { object: THREE.Object3D; apply: (open: number, apart: number) => void };
type Entry = { key: string; group: THREE.Group; moving: Moving[]; size: [number, number, number] };

const M = 0.001;
const REPEAT = 1.2;
const SLOTS: Record<Exclude<Slot, "main" | "cushion" | "second">, [colour: string, pattern: Pattern, rough: number, metal: number]> = {
  dark: ["#262628", "plain", 0.6, 0], metal: ["#b3935a", "metal", 0.32, 0.9], white: ["#f3f1ed", "plain", 0.55, 0], glass: ["#dfe9ec", "plain", 0.05, 0], green: ["#56704a", "plain", 0.9, 0], light: ["#fff3dc", "plain", 0.5, 0], screen: ["#101114", "plain", 0.25, 0.1], wood: ["#a67c52", "wood", 0.6, 0],
};

const shade = (hex: string, by: number) => {
  const c = new THREE.Color(hex);
  return `#${c.lerp(new THREE.Color(by < 0 ? "#000" : "#fff"), Math.abs(by)).getHexString()}`;
};

/**
 * Tiles at their real size with the chosen joint between them. Each tile shows
 * another part of the material, as real ones do.
 */
function tiles(t: Tiling, grout: string, m: Mat, source: CanvasImageSource): { canvas: HTMLCanvasElement; size: [number, number] } {
  const even = (mm: number) => 2 * Math.max(1, Math.ceil(1_200 / mm / 2));
  const [cols, rows] = [even(t.w), even(t.l)];
  const [W, H] = [cols * t.w, rows * t.l];
  const px = 1_536 / Math.max(W, H);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.round(W * px), Math.round(H * px)];
  const g = canvas.getContext("2d")!;
  // To the pixel, so the repeat has no seam.
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  g.fillStyle = grout;
  g.fillRect(0, 0, W, H);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // Never thinner than a pixel and a half, or a fine joint disappears from across the room.
  const gap = Math.max(t.gap, 1.5 / px);
  const [sw, sh] = [t.w - gap, t.l - gap];
  const k = Math.min(1, 1_200 / Math.max(sw, sh)) * (512 / 1_200);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const at = [rnd(), rnd(), rnd()];
      const shift = t.lay === "brick" && r % 2 ? t.w / 2 : 0;
      for (const x of shift && c === cols - 1 ? [c * t.w + shift, c * t.w + shift - W] : [c * t.w + shift]) {
        g.drawImage(source, at[0] * (512 - sw * k), at[1] * (512 - sh * k), sw * k, sh * k, x + gap / 2, r * t.l + gap / 2, sw, sh);
        g.globalAlpha = at[2] * 0.05;
        g.fillStyle = m.pattern === "marble" ? "#fff" : "#000";
        g.fillRect(x + gap / 2, r * t.l + gap / 2, sw, sh);
        g.globalAlpha = 1;
      }
    }
  return { canvas, size: [W, H] };
}

/** Soft noise that joins up at the edges, `cols` by `rows` waves across the picture. 0 to 1. */
function noise(cols: number, rows: number, seed: number, octaves = 4) {
  const at = (x: number, y: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const one = (u: number, v: number, w: number, h: number) => {
    const [x, y] = [u * w, v * h], [i, j] = [Math.floor(x), Math.floor(y)], [a, b] = [x - i, y - j];
    const [p, q] = [a * a * (3 - 2 * a), b * b * (3 - 2 * b)];
    const wrap = (n: number, m: number) => ((n % m) + m) % m;
    const [i0, i1, j0, j1] = [wrap(i, w), wrap(i + 1, w), wrap(j, h), wrap(j + 1, h)];
    return (at(i0, j0) * (1 - p) + at(i1, j0) * p) * (1 - q) + (at(i0, j1) * (1 - p) + at(i1, j1) * p) * q;
  };
  return (u: number, v: number) => { let [sum, size, part] = [0, 0, 1]; for (let o = 0; o < octaves; o++) { sum += one(u, v, cols << o, rows << o) * part; size += part; part *= 0.5; } return sum / size; };
}
/** Colours every point of the picture between two shades of the material. */
function tone(g: CanvasRenderingContext2D, n: number, colour: string, dark: string, pale: string, of: (u: number, v: number) => number) {
  const [d, m, l] = [dark, colour, pale].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const img = g.createImageData(n, n);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const t = Math.max(-1, Math.min(1, of(x / n, y / n))), to = t < 0 ? d : l, k = Math.abs(t);
    for (let c = 0; c < 3; c++) img.data[i + c] = m[c] + (to[c] - m[c]) * k;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** A seamless picture of a material, drawn once. One repeat is 1.2 m wide. */
function paint(pattern: Pattern, colour: string): HTMLCanvasElement {
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = colour;
  g.fillRect(0, 0, n, n);
  if (/^#[0-9a-f]{6}$/i.test(colour) && (pattern === "wood" || pattern === "planks" || pattern === "marble")) {
    if (pattern === "marble") {
      const [bend, field, cloud, fine] = [noise(2, 2, 3), noise(2, 2, 11, 6), noise(3, 3, 5), noise(5, 5, 23, 5)];
      const light = new THREE.Color(colour).getHSL({ h: 0, s: 0, l: 0 }).l > 0.4;
      tone(g, n, colour, shade(colour, light ? -0.5 : -0.25), shade(colour, light ? 0.35 : 0.6), (u, v) => {
        const [a, b] = [u + (bend(u, v) - 0.5) * 0.5, v + (bend(v, u) - 0.5) * 0.5];
        const [one, two] = [Math.abs(field(a, b) - 0.5), Math.abs(fine(a, b) - 0.5)];
        const vein = Math.max(0, 1 - one / 0.014) * 0.62 + Math.max(0, 1 - one / 0.07) * 0.16 + Math.max(0, 1 - two / 0.008) * 0.2;
        return light ? (cloud(u, v) - 0.5) * 0.5 - vein : (cloud(u, v) - 0.6) * 0.5 + vein;
      });
    } else {
      const [sway, bands, pores] = [noise(3, 2, 4), noise(30, 1, 9, 4), noise(170, 6, 17, 2)];
      tone(g, n, colour, shade(colour, -0.42), shade(colour, 0.3), (u, v) => {
        // Every plank is another piece of the tree.
        const cut = pattern === "planks" ? Math.floor(u * 6) * 0.37 : 0;
        const at = u + (sway(u, v + cut) - 0.5) * 0.045;
        const pore = pores(u, v + cut);
        return (bands(at + cut * 0.6, v + cut) - 0.5) * 0.85 + (pore - 0.5) * 0.3 - (pore < 0.24 ? 0.1 : 0);
      });
    }
  }
  if (pattern === "planks") {
    for (let i = 0; i < 6; i++) {
      const [a, b] = [(n / 6) * i, (n / 6) * (i + 1)];
      g.fillStyle = rnd() < 0.5 ? "#000" : "#fff";
      g.globalAlpha = rnd() * 0.13;
      g.fillRect(a, 0, b - a, n);
      g.globalAlpha = 1;
      g.fillStyle = shade(colour, -0.45);
      g.fillRect(a, 0, 1.2, n);
      g.fillRect(a, ((i * 0.37) % 1) * n, b - a, 1.2);
    }
  }
  if (pattern === "terrazzo")
    for (let i = 0; i < 620; i++) {
      g.fillStyle = [shade(colour, -0.4), shade(colour, 0.55), "#b8694a", "#6f8577", "#d1a65a", shade(colour, -0.18)][Math.floor(rnd() * 6)];
      const [x, y, size, sides, from] = [rnd() * n, rnd() * n, 1.5 + rnd() * rnd() * 9, 4 + Math.floor(rnd() * 3), rnd() * 6];
      const chip = Array.from({ length: sides }, (_, k) => { const a = from + (k / sides) * Math.PI * 2, far = size * (0.65 + rnd() * 0.5); return [Math.cos(a) * far, Math.sin(a) * far]; });
      // Again on the other side, so a chip on the edge joins up.
      for (const dx of [0, x < 12 ? n : x > n - 12 ? -n : 0]) for (const dy of [0, y < 12 ? n : y > n - 12 ? -n : 0]) { g.beginPath(); chip.forEach(([a, b]) => g.lineTo(x + a + dx, y + b + dy)); g.fill(); }
    }
  if (pattern === "weave")
    for (let y = 0; y < n; y += 4)
      for (let x = 0; x < n; x += 4) {
        g.fillStyle = shade(colour, ((x + y) / 4) % 2 ? -0.1 - rnd() * 0.08 : 0.05 + rnd() * 0.06);
        g.fillRect(x, y, 3.4, 3.4);
      }
  if (pattern === "tile")
    for (let i = 0; i < 4; i++) {
      const [x, y] = [(i % 2) * (n / 2), Math.floor(i / 2) * (n / 2)];
      g.fillStyle = shade(colour, (rnd() - 0.5) * 0.09);
      g.fillRect(x + 1.5, y + 1.5, n / 2 - 3, n / 2 - 3);
      g.strokeStyle = shade(colour, -0.25);
      g.lineWidth = 2;
      g.strokeRect(x, y, n / 2, n / 2);
    }
  if (pattern === "fluted")
    for (let x = 0; x < 24; x++) {
      const w = n / 24;
      const l = g.createLinearGradient(x * w, 0, (x + 1) * w, 0);
      l.addColorStop(0, shade(colour, -0.55));
      l.addColorStop(0.18, shade(colour, -0.05));
      l.addColorStop(0.5, shade(colour, 0.12));
      l.addColorStop(0.82, shade(colour, -0.08));
      l.addColorStop(1, shade(colour, -0.55));
      g.fillStyle = l;
      g.fillRect(x * w, 0, w, n);
    }
  if (pattern === "metal") {
    g.globalAlpha = 0.1;
    for (let i = 0; i < 700; i++) {
      g.fillStyle = rnd() < 0.5 ? "#000" : "#fff";
      g.fillRect(rnd() * n, 0, 0.7, n);
    }
    g.globalAlpha = 1;
  }
  return c;
}

/** Lays the texture at its real size on any shape, with the grain along `grain` (0 = x, 1 = y, 2 = z). */
function mapUv(geometry: THREE.BufferGeometry, grain: number, shift = 0) {
  const p = geometry.getAttribute("position");
  const n = geometry.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const normal = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const flat = normal.indexOf(Math.max(...normal));
    const rest = [0, 1, 2].filter((a) => a !== flat);
    const v = rest.includes(grain) ? grain : rest[1];
    const u = rest.find((a) => a !== v)!;
    uv[i * 2] = p.getComponent(i, u) / REPEAT + shift;
    uv[i * 2 + 1] = p.getComponent(i, v) / REPEAT + shift * 1.7;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}
const hash = (s: string) => {
  let n = 0;
  for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return (n % 997) / 997;
};

/** A cabinet handle in its real length and style, centred, standing out along z. `side` = lying across a drawer. */
function pull(p: Part | undefined, along: number, side: boolean) {
  const style = p ? handleStyle(p.name) : "bar";
  const small = style === "knob" || style === "tbar";
  const long = !p ? (side ? Math.min(0.3, along * 0.5) : Math.min(0.22, along * 0.3)) : small ? Math.max(0.025, Math.min(0.06, p.w * M)) : Math.min(along * 0.92, p.w * M + 0.02);
  // Drawn lying down, then stood up for doors.
  const turn = (g: THREE.BufferGeometry) => (side ? g : g.rotateZ(Math.PI / 2));
  const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => turn(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const feet = [-1, 1].map((n) => () => box(0.01, 0.01, 0.022, n * (long / 2 - 0.012), 0, -0.008));
  const make = (): THREE.BufferGeometry[] => {
    if (!p) return [box(long, 0.012, 0.022)];
    if (style === "knob") return [new THREE.SphereGeometry(long / 2, 20, 14).scale(1, 1, 0.7).translate(0, 0, 0.008), new THREE.CylinderGeometry(0.006, 0.006, 0.02, 12).rotateX(Math.PI / 2).translate(0, 0, -0.01)];
    if (style === "tbar") return [turn(new THREE.CylinderGeometry(0.006, 0.006, Math.max(0.05, long), 14).rotateZ(Math.PI / 2).translate(0, 0, 0.012)), new THREE.CylinderGeometry(0.005, 0.005, 0.03, 12).rotateX(Math.PI / 2).translate(0, 0, -0.004)];
    if (style === "cup") return [new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(long, 0.045, 0.05).translate(0, -0.01, -0.012)];
    if (style === "edge") return [box(long, 0.004, 0.034, 0, 0.012, -0.004), box(long, 0.018, 0.004, 0, 0.004, 0.011)];
    if (style === "strap") return [box(long, 0.022, 0.006, 0, 0, 0.004), ...feet.map((f) => f())];
    if (style === "arch") return [turn(new THREE.TorusGeometry(long / 2, 0.005, 10, 28, Math.PI).rotateX(Math.PI / 2).scale(1, 1, Math.min(1, 0.07 / long)).translate(0, 0, -0.018))];
    if (style === "square") return [box(long, 0.012, 0.012, 0, 0, 0.01), ...feet.map((f) => f())];
    return [turn(new THREE.CylinderGeometry(0.006, 0.006, long, 14).rotateZ(Math.PI / 2).translate(0, 0, 0.012)), ...feet.map((f) => f())];
  };
  return { long, make };
}

/** Light behaves as on the real thing: polish on stone, tiles and gloss, a soft edge on cloth. */
function finish(rough: number, metal: number, pattern: Pattern) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: rough, metalness: metal });
  if (!metal && rough < 0.4) { m.clearcoat = 0.45; m.clearcoatRoughness = 0.08; }
  if (pattern === "weave" || rough >= 0.95) { m.sheen = 0.18; m.sheenRoughness = 0.6; m.sheenColor.set("#fff6ea"); }
  return m;
}
/** Grain, threads and joints that can be felt: the picture itself is the height. */
const DEPTH: Partial<Record<Pattern, number>> = { wood: 0.5, planks: 0.9, weave: 1.6, fluted: 5, tile: 1.4, metal: 0.3 };
function relief(m: THREE.MeshStandardMaterial, pattern: Pattern) {
  const by = DEPTH[pattern];
  if (by) { m.bumpMap = m.map; m.bumpScale = by; }
}

export class RoomEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.05, 200);
  private controls: OrbitControls;
  private sun = new THREE.DirectionalLight("#fff4e4", 2.1);
  private sky = new THREE.HemisphereLight("#ffffff", "#cfc6b8", 0.75);
  private lamps = new THREE.Group();
  private shell = new THREE.Group();
  private shellKey = "";
  private tops = new THREE.Group();
  private topsKey = "";
  private inner = new THREE.Group();
  private innerKey = "";
  private standing = false;
  private things = new Map<string, Entry>();
  private outline: THREE.LineSegments;
  private textures = new Map<string, THREE.Texture>();
  private surfaces = new Map<string, THREE.MeshStandardMaterial>();
  private data!: RoomData;
  private options: Options = { selected: null, open: false, apart: false, evening: false };
  private at = { open: 0, apart: 0 };
  private frame = 0;
  private goal: { eye: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private alive = true;
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private stop: () => void;

  constructor(private canvas: HTMLCanvasElement, private on: { select: (id: string | null) => void; move: (id: string, x: number, z: number, done: boolean) => void }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: "#0a84ff", depthTest: false, transparent: true }));
    this.outline.renderOrder = 9;
    this.scene.add(this.sun, this.sun.target, this.sky, this.lamps, this.shell, this.tops, this.inner, this.outline);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.still;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener("change", () => this.draw());
    const size = new ResizeObserver(() => this.resize());
    size.observe(canvas.parentElement!);
    const off = this.listen();
    this.stop = () => {
      size.disconnect();
      off();
    };
    this.resize();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  private surface(key: string, colour: string, pattern: Pattern, photo: string | null, rough: number, metal: number) {
    const known = this.surfaces.get(key);
    if (known) return known;
    const m = finish(rough, metal, pattern);
    if (photo?.startsWith("/photo/")) {
      m.color.set(colour);
      new THREE.TextureLoader().load(photo, (t) => {
        this.fit(t);
        m.map = t;
        m.color.set("#fff");
        m.needsUpdate = true;
        this.draw();
      });
    } else if (pattern === "plain") m.color.set(colour);
    else {
      const k = pattern + colour;
      let t = this.textures.get(k);
      if (!t) this.textures.set(k, (t = this.fit(new THREE.CanvasTexture(paint(pattern, colour)))));
      m.map = t;
      relief(m, pattern);
    }
    this.surfaces.set(key, m);
    return m;
  }
  private fit(t: THREE.Texture) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  private of(m: Mat | undefined, fallback: string, pattern: Pattern = "plain") {
    if (!m) return this.surface(`=${fallback}${pattern}`, fallback, pattern, null, 0.6, 0);
    const rough = m.kind === "stone" ? 0.22 : m.kind === "tile" ? 0.35 : m.kind === "fabric" ? 0.95 : m.kind === "leather" ? 0.45 : m.kind === "paint" ? 0.92 : m.kind === "metal" ? 0.32 : /gloss/i.test(m.name) ? 0.12 : 0.55;
    return this.surface(`${m.id}${m.colour}${m.pattern}${m.photo}`, m.colour, m.pattern, m.photo, rough, m.kind === "metal" ? 0.85 : 0);
  }
  /** A floor or wall laid in tiles. */
  private laid(m: Mat, t: Tiling, grout: string) {
    const key = `tiled${m.id}${m.colour}${m.pattern}${m.photo}${JSON.stringify([t.l, t.w, t.gap, t.lay])}${grout}`;
    const known = this.surfaces.get(key);
    if (known) return known;
    const made = finish(m.kind === "stone" ? 0.22 : 0.35, 0, m.pattern);
    const draw = (source: CanvasImageSource) => {
      const { canvas, size } = tiles(t, grout, m, source);
      made.map?.dispose();
      made.map = this.fit(new THREE.CanvasTexture(canvas));
      made.map.repeat.set((REPEAT * 1_000) / size[0], (REPEAT * 1_000) / size[1]);
      relief(made, "tile");
      made.needsUpdate = true;
    };
    // The plain tile picture has its own thin lines, which the real joints replace.
    draw(paint(m.pattern === "tile" ? "plain" : m.pattern, m.colour));
    if (m.photo?.startsWith("/photo/")) {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = 512;
        c.getContext("2d")!.drawImage(img, 0, 0, 512, 512);
        draw(c);
        this.draw();
      };
      img.src = m.photo;
    }
    this.surfaces.set(key, made);
    return made;
  }
  /** The colour of a handle, skirting or cornice. */
  /** What you see through a window or a glass door, frame included. */
  private view3(kind: "window" | "entry", w: number, h: number) {
    const evening = this.options.evening;
    const key = `:${kind}${Math.round(w / 100)}x${Math.round(h / 100)}${evening ? "e" : ""}`;
    const had = this.surfaces.get(key);
    if (had) return had;
    const c = document.createElement("canvas");
    [c.width, c.height] = [Math.round(Math.min(640, w / 5)), Math.round(Math.min(480, h / 5))];
    const g = c.getContext("2d")!;
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    for (const [at, colour] of (evening ? [[0, "#16233d"], [0.7, "#3d4a68"], [1, "#6b5a5e"]] : [[0, "#b9dbf0"], [0.62, "#eaf5fb"], [1, "#f6efe2"]]) as [number, string][]) sky.addColorStop(at, colour);
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    // A low, hazy skyline.
    g.fillStyle = evening ? "#26324a" : "#d3dfe5";
    for (let x = 0, n = hash(key) % 97; x < c.width; n = (n * 31 + 7) % 97) { const run = 18 + (n % 5) * 9; const tall = c.height * (0.12 + (n % 7) * 0.035); g.fillRect(x, c.height - tall, run, tall); x += run + (n % 3) * 8; }
    const bar = Math.max(6, c.width * 0.022);
    g.fillStyle = "#3a3633";
    const parts = kind === "entry" ? 2 : Math.max(1, Math.round(w / 1_100));
    for (let n = 0; n <= parts; n++) g.fillRect(Math.min(c.width - bar, Math.max(0, (c.width * n) / parts - bar / 2)), 0, bar, c.height);
    g.fillRect(0, 0, c.width, bar);
    g.fillRect(0, c.height - bar, c.width, bar);
    if (kind === "entry") { g.fillStyle = "#c9a45c"; for (const s of [-1, 1]) g.fillRect(c.width / 2 + s * (bar + 8) - 3, c.height * 0.42, 6, c.height * 0.22); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: evening ? 0.35 : 0.75, roughness: 0.12, metalness: 0 });
    this.textures.set(key, t);
    this.surfaces.set(key, m);
    return m;
  }

  private partLook(p: Part) {
    return this.surface(`part${p.colour}${p.pattern}`, p.colour, p.pattern, null, p.pattern === "metal" ? 0.32 : 0.6, p.pattern === "metal" ? 0.9 : 0);
  }
  private slot(slot: Slot, main: THREE.MeshStandardMaterial, colour: string) {
    if (slot === "main" || slot === "cushion") return main;
    if (slot === "second") return this.surface(`2${colour}`, shade(colour, -0.28), "plain", null, 0.85, 0);
    const [c, pattern, rough, metal] = SLOTS[slot];
    const m = this.surface(`:${slot}`, c, pattern, null, rough, metal);
    if (slot === "glass") Object.assign(m, { transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    if (slot === "light") {
      m.emissive.set("#ffdca6");
      m.emissiveIntensity = this.options.evening ? 2.6 : 0.7;
    }
    return m;
  }

  private again = () => {};
  /** Redraws whatever is different. Unchanged furniture is kept and only moved. */
  update(data: RoomData, mats: Mats, options: Options, parts: Parts = {}) {
    const first = !this.data;
    this.again = () => this.update(data, mats, options, parts);
    this.data = data;
    this.options = options;
    const { w, d, h } = data.room;

    const shell = JSON.stringify([data.room, data.zones && openings(data), options.evening, data.floor, data.walls, data.floor && mats[data.floor], data.walls && mats[data.walls], data.ceiling && mats[data.ceiling], data.tiling, [data.tiling?.floor?.grout, data.tiling?.walls?.grout, data.parts?.skirting, data.parts?.cornice].map((id) => id && parts[id]?.colour)]);
    if (shell !== this.shellKey) {
      this.shellKey = shell;
      this.clear(this.shell);
      const face = (where: "floor" | "walls", plain: string) => {
        const m = data[where] ? mats[data[where]] : undefined;
        const t = tilingOf(data, where, mats);
        return m && t ? this.laid(m, t, (t.grout && parts[t.grout]?.colour) || "#b9b6b0") : this.of(m, plain);
      };
      const floor = face("floor", "#d8d2c8");
      const wall = face("walls", "#f2efe9");
      const plane = (pw: number, ph: number, m: THREE.Material, pos: [number, number, number], rot: [number, number, number], shadow = true) => {
        const g = new THREE.PlaneGeometry(pw * M, ph * M);
        const uv = g.getAttribute("uv");
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * pw * M) / REPEAT, (uv.getY(i) * ph * M) / REPEAT);
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(pos[0] * M, pos[1] * M, pos[2] * M);
        mesh.rotation.set(...rot);
        mesh.receiveShadow = shadow;
        this.shell.add(mesh);
      };
      const corners = outline(data.room);
      const flat = (m: THREE.Material, y: number, up: boolean) => {
        const g = new THREE.ShapeGeometry(new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x * M, (up ? -z : z) * M))));
        const uv = g.getAttribute("uv");
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / REPEAT, uv.getY(i) / REPEAT);
        const mesh = new THREE.Mesh(g, m);
        mesh.position.y = y * M;
        mesh.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
        mesh.receiveShadow = up;
        this.shell.add(mesh);
      };
      flat(floor, 0, true);
      flat(this.of(data.ceiling ? mats[data.ceiling] : undefined, "#fbfaf8"), h, false);
      // Walls are one-sided, so the ones between you and the room can't be seen.
      corners.forEach((p, n) => {
        const q = corners[(n + 1) % corners.length];
        const run = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (run < 1) return;
        const inward = [-(q[1] - p[1]) / run, (q[0] - p[0]) / run];
        const side = (tall: number, m: THREE.Material, y: number, out: number) => plane(run, tall, m, [(p[0] + q[0]) / 2 + inward[0] * out, y, (p[1] + q[1]) / 2 + inward[1] * out], [0, Math.atan2(inward[0], inward[1]), 0]);
        side(h, wall, h / 2, 0);
        // Skirting and cornice: a thin strip on the room side of each wall.
        for (const [id, top] of [[data.parts?.skirting, false], [data.parts?.cornice, true]] as const) {
          const part = id ? parts[id] : undefined;
          if (!part) continue;
          const tall = Math.min(300, part.h);
          side(tall, this.partLook(part), top ? h - tall / 2 : tall / 2, top ? tall / 2 : 15);
        }
      });
      if (data.zones?.length) {
        // The space stands on a slab, and the cut through its walls is dark, like an architect's model.
        const slab = this.mesh(new THREE.BoxGeometry((w + 500) * M, 140 * M, (d + 500) * M), this.of(undefined, "#efeae1"));
        slab.position.set((w / 2) * M, -80 * M, (d / 2) * M);
        this.shell.add(slab);
        if (!data.room.cut) for (const [side, x, z, a, b] of [["back", w / 2, -100, w + 400, 200], ["front", w / 2, d + 100, w + 400, 200], ["left", -100, d / 2, 200, d], ["right", w + 100, d / 2, 200, d]] as const) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(a * M, 20 * M, b * M), this.of(undefined, "#4a423b"));
          cap.position.set(x * M, (h + 10) * M, z * M);
          cap.userData.side = side;
          this.shell.add(cap);
        }
      }
      // Wet rooms are tiled, whatever the floor outside is.
      const boards = data.floor && ["wood", "planks", "weave"].includes(mats[data.floor]?.pattern ?? "");
      if (boards) for (const z of data.zones ?? []) if (WET.has(z.kind)) plane(z.w, z.d, this.surface("wet-floor", "#e3e6e4", "tile", null, 0.35, 0), [z.x + z.w / 2, 6, z.z + z.d / 2], [-Math.PI / 2, 0, 0]);
      const { windows, entry } = openings(data);
      const pane = (kind: "window" | "entry", from: number, to: number, low: number, high: number, side: string) => {
        const run = to - from;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(run * M, (high - low) * M), this.view3(kind, run, high - low));
        const m = (from + to) / 2;
        const [x, z, turn] = side === "back" ? [m, 12, 0] : side === "front" ? [m, d - 12, Math.PI] : side === "left" ? [12, m, Math.PI / 2] : [w - 12, m, -Math.PI / 2];
        mesh.position.set(x * M, ((low + high) / 2) * M, z * M);
        mesh.rotation.y = turn;
        this.shell.add(mesh);
        if (kind === "entry") return;
        // A sill board that catches the light.
        const sill = this.mesh(new THREE.BoxGeometry((run + 80) * M, 30 * M, 90 * M), this.of(undefined, "#ffffff"));
        sill.position.set((x + Math.sin(turn) * 35) * M, (low - 15) * M, (z + Math.cos(turn) * 35) * M);
        sill.rotation.y = turn;
        sill.userData.side = side;
        this.shell.add(sill);
      };
      for (const v of windows) pane("window", v.from, v.to, v.sill, v.head, v.side);
      if (entry) pane("entry", entry.x - entry.w / 2, entry.x + entry.w / 2, 0, Math.min(h - 100, 2_400), "front");
      const far = Math.max(w, d, h) * M;
      this.sun.position.set(w * M * 0.85, h * M + far * 0.9, d * M + far * 0.75);
      this.sun.target.position.set((w * M) / 2, 0, (d * M) / 2);
      Object.assign(this.sun.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: 0.1, far: far * 4 });
      this.sun.shadow.camera.updateProjectionMatrix();
    }

    const full = !!options.tall || this.standing;
    const inner = JSON.stringify([data.partitions, h, full, data.walls && mats[data.walls]]);
    if (inner !== this.innerKey) {
      this.innerKey = inner;
      this.clear(this.inner);
      const face = this.of(data.walls ? mats[data.walls] : undefined, "#f2efe9");
      for (const p of data.partitions ?? []) this.partition(p, full ? h : 1_150, h, face);
    }

    const seen = new Set<string>();
    for (const u of data.units) {
      const { x: _x, wall: _w, label: _l, ...look } = u;
      void [_x, _w, _l];
      const e = this.thing(u.id, JSON.stringify([look, data.carcass, u.finish && mats[u.finish]?.colour, u.finish && mats[u.finish]?.photo, data.parts?.handle && parts[data.parts.handle]?.name]), () => this.cabinet(u, data, mats, data.parts?.handle ? parts[data.parts.handle] : undefined));
      const p = place(u, data.room);
      e.group.position.set(p.x * M, p.y * M, p.z * M);
      e.group.rotation.y = (p.turn * Math.PI) / 2;
      seen.add(u.id);
    }
    for (const i of data.items) {
      const m = i.finish ? mats[i.finish] : undefined;
      const e = this.thing(i.id, JSON.stringify([i.shape, i.w, i.d, i.h, i.finish, m?.colour, m?.photo, i.extras]), () => this.furniture(i, m, mats));
      e.group.position.set(i.x * M, i.y * M, i.z * M);
      e.group.rotation.y = (i.turn * Math.PI) / 180;
      seen.add(i.id);
    }
    for (const [id, e] of this.things)
      if (!seen.has(id)) {
        this.clear(e.group);
        this.scene.remove(e.group);
        this.things.delete(id);
      }

    const tops = JSON.stringify([worktops(data), data.worktop, data.worktop && mats[data.worktop]]);
    if (tops !== this.topsKey) {
      this.topsKey = tops;
      this.clear(this.tops);
      for (const t of worktops(data)) {
        const g = mapUv(new THREE.BoxGeometry(t.w * M, WORKTOP_THICKNESS * M, t.d * M).translate((t.w * M) / 2, (WORKTOP_THICKNESS * M) / 2, (t.d * M) / 2), 0);
        const mesh = this.mesh(g, this.of(data.worktop ? mats[data.worktop] : undefined, "#e9e6e1"));
        const p = place({ ...data.units[0], wall: t.wall, x: t.x, w: t.w, d: t.d, kind: "base" }, data.room);
        mesh.position.set(p.x * M, t.y * M, p.z * M);
        mesh.rotation.y = (p.turn * Math.PI) / 2;
        this.tops.add(mesh);
      }
    }

    this.light();
    const chosen = options.selected ? this.things.get(options.selected) : undefined;
    this.outline.visible = !!chosen;
    if (chosen) {
      const [sx, sy, sz] = chosen.size;
      const unit = data.units.some((u) => u.id === options.selected);
      this.outline.scale.set(sx * M + 0.02, sy * M + 0.02, sz * M + 0.02);
      this.outline.rotation.copy(chosen.group.rotation);
      this.outline.position.copy(new THREE.Vector3(unit ? (sx * M) / 2 : 0, (sy * M) / 2, unit ? (sz * M) / 2 : 0).applyEuler(chosen.group.rotation).add(chosen.group.position));
    }
    if (first) this.view("corner");
    this.draw();
  }

  /** The whole room as one 3D file that other design software opens. */
  async model(): Promise<Blob> {
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const all = new THREE.Group();
    for (const g of [this.shell, this.inner, this.tops, ...[...this.things.values()].map((t) => t.group)]) {
      const copy = g.clone(true);
      copy.visible = true;
      all.add(copy);
    }
    const out = await new GLTFExporter().parseAsync(all, { binary: true, maxTextureSize: 1024 });
    return new Blob([out as ArrayBuffer], { type: "model/gltf-binary" });
  }

  private light() {
    const evening = this.options.evening;
    this.sun.intensity = evening ? 0.12 : 2.1;
    this.sun.color.set(evening ? "#8fa4c8" : "#fff4e4");
    // Inside, light comes back from every wall and the ceiling.
    this.sky.intensity = evening ? (this.standing ? 0.3 : 0.16) : this.standing ? 2.3 : 0.75;
    this.sky.groundColor.set(this.standing ? "#f3ece0" : "#cfc6b8");
    this.scene.environmentIntensity = evening ? 0.12 : this.standing ? 0.6 : 0.42;
    const glow = this.surfaces.get(":light");
    if (glow) glow.emissiveIntensity = evening ? 2.6 : 0.7;
    this.lamps.clear();
    if (!evening) return;
    const lit = this.data.items.filter((i) => SHAPES[i.shape]?.hang === "ceiling" || i.shape === "floor_lamp" || i.shape === "tv_wall").slice(0, 6);
    const spots = lit.length ? lit.map((i) => [i.x, i.shape === "floor_lamp" ? i.h - 100 : i.shape === "tv_wall" ? 700 : i.y - 60, i.shape === "tv_wall" ? i.z + i.d : i.z]) : [[this.data.room.w / 2, this.data.room.h - 200, this.data.room.d / 2]];
    for (const [x, y, z] of spots) {
      const l = new THREE.PointLight("#ffc98a", 9 / Math.sqrt(spots.length), 0, 1.7);
      l.position.set(x * M, y * M, z * M);
      this.lamps.add(l);
    }
  }

  private thing(id: string, key: string, build: () => Omit<Entry, "key">) {
    const old = this.things.get(id);
    if (old?.key === key) return old;
    if (old) {
      this.clear(old.group);
      this.scene.remove(old.group);
    }
    const e = { key, ...build() };
    e.group.traverse((o) => (o.userData.id = id));
    e.moving.forEach((m) => m.apply(this.at.open, this.at.apart));
    this.scene.add(e.group);
    this.things.set(id, e);
    return e;
  }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** One inner wall, along its line. `tall` is how much of it to show. */
  private partition(p: Partition, tall: number, h: number, paint: THREE.Material) {
    const dark = this.surface("frame", "#232326", "plain", null, 0.4, 0.5);
    const wood = this.surface("inner-door", "#a67c52", "wood", null, 0.55, 0);
    const box = (run: number, high: number, thick: number, m: THREE.Material, x: number, y: number, z: number, turn: number, shadow = true) => {
      const mesh = this.mesh(mapUv(new THREE.BoxGeometry(run * M, high * M, thick * M), 1), m);
      mesh.castShadow = shadow;
      mesh.position.set(x * M, (y + high / 2) * M, z * M);
      mesh.rotation.y = turn;
      this.inner.add(mesh);
    };
    p.path.slice(1).forEach((b, n) => {
      const a = p.path[n];
      const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (run < 1) return;
      const turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (p.door) {
        const top = Math.min(tall, 2_100);
        // The leaf stands open, so the way through is clear to see.
        const open = turn - 1.15 * swingOf(this.data, p);
        box(run, top, 40, wood, a[0] + (Math.cos(open) * run) / 2, 0, a[1] - (Math.sin(open) * run) / 2, open);
        if (tall > 2_100) box(run, tall - 2_100, 100, paint, x, 2_100, z, turn);
        return;
      }
      // A little longer than its line, so curved pieces and corners close.
      if (p.kind === "solid") { if (tall < h) box(run + 60, 12, 102, this.of(undefined, "#4a423b"), x, tall, z, turn, false); return box(run + 60, tall, 100, paint, x, 0, z, turn); }
      if (p.kind === "glass") {
        box(run, tall, 12, this.slot("glass", dark, "#fff"), x, 0, z, turn, false);
        box(run, 60, 50, dark, x, 0, z, turn);
        if (tall === h) box(run, 60, 50, dark, x, h - 60, z, turn);
        if (p.path.length < 5) for (let u = 0; u <= Math.round(run / 1_000); u++) { const k = u / Math.max(1, Math.round(run / 1_000)) - 0.5; box(40, tall, 50, dark, x + Math.cos(turn) * run * k, 0, z - Math.sin(turn) * run * k, turn); }
        return;
      }
      const slats = Math.max(1, Math.round(run / 130));
      for (let u = 0; u < slats; u++) { const k = (u + 0.5) / slats - 0.5; box(45, tall, 70, wood, x + Math.cos(turn) * run * k, 0, z - Math.sin(turn) * run * k, turn); }
      for (const y of [0, tall * 0.5, tall - 60]) box(run + 40, 60, 60, wood, x, y, z, turn);
    });
  }

  private cabinet(u: Unit, data: RoomData, mats: Mats, handle?: Part) {
    const group = new THREE.Group();
    const moving: Moving[] = [];
    const carcass = this.of(data.carcass ? mats[data.carcass] : undefined, "#f3f1ec");
    const front = this.of(u.finish ? mats[u.finish] : undefined, "#c9b79c");
    const back = this.of(undefined, "#e8e4dc");
    const brass = this.slot("metal", front, "#fff");
    const middle = new THREE.Vector3(u.w / 2, u.h / 2, u.d / 2).multiplyScalar(M);
    buildUnit(u, data.carcass).panels.forEach((p: Panel, n) => {
      const [w, h, d] = p.size.map((v) => Math.max(1, v) * M);
      const grain = p.size.indexOf(p.l);
      const pivot = new THREE.Group();
      const hinge = p.open?.kind === "swing" ? p.open.hinge : null;
      const corner = new THREE.Vector3(...p.at).multiplyScalar(M);
      const home = corner.clone().add(new THREE.Vector3(hinge === "right" ? w : 0, 0, 0));
      const g = mapUv(new THREE.BoxGeometry(w, h, d), Math.max(0, grain), hash(`${u.id}${n}`)).translate(hinge === "right" ? -w / 2 : w / 2, h / 2, d / 2);
      const mesh = this.mesh(g, p.material === "back" ? back : p.material === "front" ? front : carcass);
      pivot.add(mesh);
      if (p.handle) {
        const side = p.handle === "top";
        const { long, make } = pull(handle, side ? w : h, side);
        const bar = new THREE.Group();
        const metal = handle ? this.partLook(handle) : brass;
        for (const g of make()) bar.add(this.mesh(g, metal));
        bar.position.set(side ? w / 2 : (hinge === "right" ? -w : 0) + (p.handle === "left" ? 0.045 : w - 0.045), side ? h - 0.045 : u.kind === "wall" ? long / 2 + 0.05 : u.kind === "base" ? h - long / 2 - 0.06 : h / 2, d + 0.02);
        pivot.add(bar);
      }
      const away = corner.clone().add(new THREE.Vector3(w / 2, h / 2, d / 2)).sub(middle).multiplyScalar(0.75);
      const group2 = p.open?.kind === "slide" ? p.open.group % 100 : 0;
      moving.push({
        object: pivot,
        apply: (open, apart) => {
          pivot.position.copy(home).addScaledVector(away, apart);
          pivot.rotation.y = hinge ? (hinge === "left" ? -1 : 1) * 1.75 * open : 0;
          if (p.open?.kind === "slide") pivot.position.z += u.d * M * open * Math.max(0.15, 0.62 - group2 * 0.16);
        },
      });
      group.add(pivot);
    });
    return { group, moving, size: [u.w, u.h, u.d] as [number, number, number] };
  }

  private furniture(i: Item, mat: Mat | undefined, mats: Mats) {
    const shape = SHAPES[i.shape] ?? SHAPES.block;
    const colour = mat?.colour ?? shape.colour;
    const main = this.of(mat, shape.colour, shape.takes === "wood" ? "wood" : shape.takes === "soft" ? "weave" : "plain");
    const parts = new Map<Slot, THREE.BufferGeometry[]>();
    shape.build(i.w, i.h, i.d).forEach((p, n) => {
      const [w, h, d] = p.size.map((v) => Math.max(1, v) * M);
      let g: THREE.BufferGeometry;
      if (p.t === "cyl") g = new THREE.CylinderGeometry(0.5, 0.5, 1, 40).scale(w, h, d);
      else if (p.t === "ball") g = new THREE.SphereGeometry(0.5, 24, 16).scale(w, h, d);
      else if (p.round) g = new RoundedBoxGeometry(w, h, d, 3, Math.min(p.round * M, w / 2.05, h / 2.05, d / 2.05));
      else g = new THREE.BoxGeometry(w, h, d);
      const grain = p.size.indexOf(Math.max(...p.size));
      g = mapUv(g, grain, hash(`${i.id}${n}`)).translate((p.at[0] - i.w / 2) * M + w / 2, p.at[1] * M + h / 2, (p.at[2] - i.d / 2) * M + d / 2);
      parts.set(p.slot, [...(parts.get(p.slot) ?? []), g.index ? g.toNonIndexed() : g]);
    });
    const group = new THREE.Group();
    const legs = legSlots(i.shape);
    for (const [slot, list] of parts) {
      const own = slot === "cushion" || slot === "second" ? i.extras?.[slot] : legs.includes(slot) ? i.extras?.legs : null;
      const mesh = this.mesh(mergeGeometries(list)!, own && mats[own] ? this.of(mats[own], colour) : this.slot(slot, main, colour));
      if (slot === "glass" || slot === "light") mesh.castShadow = false;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    return { group, moving: [], size: [i.w, i.h, i.d] as [number, number, number] };
  }

  view(name: ViewName) {
    this.goal = null;
    // From inside, partitions stand at their full height.
    if (this.standing !== (name === "inside")) {
      this.standing = name === "inside";
      if (this.data.partitions?.length) this.again();
    }
    const { w, d, h } = this.data.room;
    const [W, D, H] = [w * M, d * M, h * M];
    const c = this.controls;
    c.enableZoom = c.enablePan = name !== "inside";
    this.camera.fov = name === "inside" ? 68 : 35;
    const wide = Math.min(1, this.camera.aspect);
    const reach = (size: number) => size / 2 / Math.tan((35 * Math.PI) / 360) / wide;
    c.minDistance = name === "inside" ? 0 : 1;
    c.maxDistance = reach(Math.max(W, D, H)) * 4;
    if (name === "inside") {
      const door = this.data.brief?.entrance;
      const x = door === "left" ? 1.2 + (this.data.room.cut?.side === "left" ? this.data.room.cut.w * M : 0) : door === "right" ? W - 1.2 - (this.data.room.cut?.side === "right" ? this.data.room.cut.w * M : 0) : W / 2;
      this.camera.position.set(x, 1.6, D - 0.35);
      c.target.set(x + (W / 2 - x) * 0.05, 1.55, D - 0.55);
    } else if (name === "top") {
      this.camera.position.set(W / 2, H + reach(Math.max(D * 1.15, (W * 1.1) / Math.max(1, this.camera.aspect))), D / 2 + 0.01);
      c.target.set(W / 2, 0, D / 2);
    } else if (name === "front") {
      this.camera.position.set(W / 2, H * 0.5, D + reach(Math.max(H * 1.25, (W * 1.1) / Math.max(1, this.camera.aspect))));
      c.target.set(W / 2, H * 0.48, 0);
    } else {
      const r = reach(Math.hypot(W, D, H) * (this.data.zones?.length ? 0.84 : 0.95)) ;
      this.camera.position.set(W / 2 + r * 0.5, H * 0.35 + r * 0.5, D / 2 + r * 0.74);
      c.target.set(W / 2, H * 0.32, D / 2);
    }
    this.camera.updateProjectionMatrix();
    c.update();
    this.draw();
  }

  picture() {
    const was = this.outline.visible;
    this.outline.visible = false;
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL("image/jpeg", 0.92);
    this.outline.visible = was;
    this.draw();
    return url;
  }

  /** What hangs on a wall you are looking through is hidden with it. */
  private hang() {
    if (!this.data) return;
    const { room, items } = this.data;
    const low = !!this.data.partitions?.length && !this.options.tall && !this.standing;
    const [x, z] = [this.camera.position.x / M, this.camera.position.z / M];
    const out: Record<string, boolean> = { back: z < 0, front: z > room.d, left: x < 0, right: x > room.w };
    for (const o of this.shell.children) if (o.userData.side) o.visible = !out[o.userData.side];
    for (const i of items) {
      const e = this.things.get(i.id);
      if (!e || i.y < 300) continue;
      const near = Math.abs(i.turn % 180) === 90 ? i.w : i.d;
      const by = near / 2 + 60;
      // Over a wall that is only drawn half high, a board would float.
      const floats = low && i.y > 700 && SHAPES[i.shape]?.hang !== "ceiling" && Math.min(i.x, i.z, room.w - i.x, room.d - i.z) > by + 100;
      e.group.visible = !floats && !((i.z > room.d - by && z > room.d) || (i.z < by && z < 0) || (i.x > room.w - by && x > room.w) || (i.x < by && x < 0));
    }
  }

  /** Walks into one room of the plan, or back out when there is none. */
  enter(z: Zone) {
    const { items } = this.data;
    const solid = items.filter((i) => i.h > 250 && i.y < 1_500).map((i) => { const a = (i.turn * Math.PI) / 180; return { i, p: (Math.abs(i.w * Math.cos(a)) + Math.abs(i.d * Math.sin(a))) / 2 + 220, q: (Math.abs(i.d * Math.cos(a)) + Math.abs(i.w * Math.sin(a))) / 2 + 220 }; });
    const lights = openings(this.data).windows;
    const [mx, mz] = [z.x + z.w / 2, z.z + z.d / 2];
    // The free spot from which most of the room can be seen.
    let best: [number, number] = [mx, mz];
    let far = -Infinity;
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      const [x, y] = [z.x + 380 + ((z.w - 760) * a) / 8, z.z + 380 + ((z.d - 760) * b) / 8];
      // Not inside a piece, and with nothing tall in front of the eyes.
      const run = Math.hypot(mx - x, mz - y) || 1;
      const hit = solid.some(({ i, p, q }) => [0, 300, 700, 1_200].some((t) => (t === 0 || i.h > 1_300) && t < run && Math.abs(i.x - x - ((mx - x) / run) * t) < p + (i.h > 1_300 ? 180 : 0) && Math.abs(i.z - y - ((mz - y) / run) * t) < q + (i.h > 1_300 ? 180 : 0)));
      // With the windows in view, not behind.
      const dark = lights.reduce((t, v) => { const [vx, vz] = v.side === "back" ? [(v.from + v.to) / 2, 0] : v.side === "front" ? [(v.from + v.to) / 2, this.data.room.d] : [v.side === "left" ? 0 : this.data.room.w, (v.from + v.to) / 2]; return vx > z.x - 50 && vx < z.x + z.w + 50 && vz > z.z - 50 && vz < z.z + z.d + 50 ? Math.min(t, Math.hypot(vx - x, vz - y)) : t; }, 1e4);
      const gap = Math.hypot(x - mx, y - mz) + dark * 0.6 - (hit ? 1e5 : 0);
      if (gap > far) [best, far] = [[x, y], gap];
    }
    if (!this.standing) { this.standing = true; if (this.data.partitions?.length) this.again(); }
    this.controls.enableZoom = this.controls.enablePan = false;
    this.controls.minDistance = 0;
    this.camera.fov = 72;
    this.camera.updateProjectionMatrix();
    const eye = new THREE.Vector3(best[0] * M, 1.55, best[1] * M);
    const look = new THREE.Vector3(mx * M, 1.2, mz * M).sub(eye);
    if (look.lengthSq() < 0.01) look.set(0, 0, -1);
    this.goal = { eye, target: eye.clone().add(look.normalize().multiplyScalar(0.2)) };
    if (this.still) { this.camera.position.copy(this.goal.eye); this.controls.target.copy(this.goal.target); this.goal = null; }
    this.draw();
  }

  private draw() {
    if (!this.frame && this.alive) this.frame = requestAnimationFrame(() => this.tick());
  }
  /** When the last step of a flight was drawn. */
  private last = 0;
  private tick() {
    this.frame = 0;
    const goal = { open: this.options.open ? 1 : 0, apart: this.options.apart ? 1 : 0 };
    let busy = false;
    for (const k of ["open", "apart"] as const) {
      const gap = goal[k] - this.at[k];
      if (gap === 0) continue;
      this.at[k] = this.still || Math.abs(gap) < 0.003 ? goal[k] : this.at[k] + gap * 0.13;
      busy = true;
    }
    if (busy) for (const e of this.things.values()) e.moving.forEach((m) => m.apply(this.at.open, this.at.apart));
    if (this.goal) {
      const { eye, target } = this.goal;
      // By the clock, so a slow phone arrives as soon as a fast one.
      const now = performance.now();
      const step = 1 - Math.exp(-Math.min(250, Math.max(8, now - this.last)) / 130);
      this.last = now;
      this.camera.position.lerp(eye, step);
      this.controls.target.lerp(target, step);
      if (this.camera.position.distanceTo(eye) < 0.01) { this.camera.position.copy(eye); this.controls.target.copy(target); this.goal = null; }
      busy = true;
    }
    this.controls.update();
    this.hang();
    this.renderer.render(this.scene, this.camera);
    if (busy) this.draw();
  }

  /** A first tap chooses, a drag on what is already chosen moves it, everything else turns the view. */
  private listen() {
    const ray = new THREE.Raycaster();
    const el = this.canvas;
    let down: { x: number; y: number; id: string | null; moved: boolean; drag: { plane: THREE.Plane; from: THREE.Vector3; x: number; z: number } | null } | null = null;
    const aim = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    };
    const start = (e: PointerEvent) => {
      if (e.button !== 0 || !this.data) return;
      aim(e);
      const hit = ray.intersectObjects([...this.things.values()].map((t) => t.group), true)[0];
      const id: string | null = hit?.object.userData.id ?? null;
      down = { x: e.clientX, y: e.clientY, id, moved: false, drag: null };
      if (id && id === this.options.selected) {
        const t = this.data.items.find((i) => i.id === id) ?? this.data.units.find((u) => u.id === id)!;
        down.drag = { plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y), from: hit.point.clone(), x: t.x, z: "z" in t ? t.z : 0 };
        this.controls.enabled = false;
        el.setPointerCapture(e.pointerId);
      }
    };
    const go = (e: PointerEvent, done: boolean) => {
      if (!down?.drag || !down.id) return;
      aim(e);
      const p = ray.ray.intersectPlane(down.drag.plane, new THREE.Vector3());
      if (!p) return;
      const [dx, dz] = [(p.x - down.drag.from.x) / M, (p.z - down.drag.from.z) / M];
      const side = this.data.units.find((u) => u.id === down!.id)?.wall;
      if (side) this.on.move(down.id, down.drag.x + (side === "left" || side === "right" ? dz : dx), 0, done);
      else this.on.move(down.id, down.drag.x + dx, down.drag.z + dz, done);
    };
    const move = (e: PointerEvent) => {
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
      if (down.moved) go(e, false);
    };
    const end = (e: PointerEvent) => {
      if (!down) return;
      if (down.moved) go(e, true);
      else this.on.select(down.id);
      down = null;
      this.controls.enabled = true;
    };
    const cancel = () => {
      down = null;
      this.controls.enabled = true;
    };
    // Before the orbit controls see it, so a drag on furniture doesn't also turn the room.
    el.addEventListener("pointerdown", start, true);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", cancel);
    return () => {
      el.removeEventListener("pointerdown", start, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", cancel);
    };
  }

  private clear(g: THREE.Object3D) {
    g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    g.clear();
  }
  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.frame);
    this.stop();
    this.controls.dispose();
    this.scene.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.surfaces.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
