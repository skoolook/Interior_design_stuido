import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { WORKTOP_THICKNESS, buildUnit, outline, place, worktops, type Item, type Partition, type Panel, type RoomData, type Unit } from "@/lib/cabinet";
import type { Mat, Mats, Pattern } from "@/lib/materials";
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
  const grain = (x0: number, x1: number, tone: number) => {
    if (tone) {
      g.fillStyle = shade(colour, tone);
      g.fillRect(x0, 0, x1 - x0, n);
    }
    for (let i = 0; i < (x1 - x0) / 2.2; i++) {
      const x = x0 + rnd() * (x1 - x0);
      const sway = 2 + rnd() * 5;
      g.strokeStyle = shade(colour, rnd() < 0.75 ? -0.12 - rnd() * 0.22 : 0.14);
      g.globalAlpha = 0.14 + rnd() * 0.24;
      g.lineWidth = 0.6 + rnd() * 1.8;
      g.beginPath();
      for (let y = 0; y <= n; y += 32) g.lineTo(Math.min(x1, Math.max(x0, x + Math.sin((y / n) * Math.PI * 2 + i) * sway)), y);
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  if (pattern === "wood") grain(0, n, 0);
  if (pattern === "planks") {
    for (let i = 0; i < 6; i++) {
      const [a, b] = [(n / 6) * i, (n / 6) * (i + 1)];
      grain(a, b, (rnd() - 0.5) * 0.16);
      g.fillStyle = shade(colour, -0.45);
      g.fillRect(a, 0, 1.2, n);
      g.fillRect(a, ((i * 0.37) % 1) * n, b - a, 1.2);
    }
  }
  if (pattern === "marble") {
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = shade(colour, new THREE.Color(colour).getHSL({ h: 0, s: 0, l: 0 }).l > 0.4 ? -0.4 : 0.5);
      g.globalAlpha = 0.08 + rnd() * 0.24;
      g.lineWidth = 0.6 + rnd() * 3.2;
      let [x, y] = [rnd() * n, 0];
      g.beginPath();
      g.moveTo(x, y);
      while (y < n) g.lineTo((x += (rnd() - 0.42) * 46), (y += 12 + rnd() * 26));
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  if (pattern === "terrazzo")
    for (let i = 0; i < 480; i++) {
      g.fillStyle = [shade(colour, -0.35), shade(colour, 0.5), "#a56a4c", "#6f7d70", shade(colour, -0.15)][Math.floor(rnd() * 5)];
      g.beginPath();
      g.ellipse(rnd() * n, rnd() * n, 2 + rnd() * 7, 2 + rnd() * 5, rnd() * 3, 0, 7);
      g.fill();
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
    const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal });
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
    const made = new THREE.MeshStandardMaterial({ roughness: m.kind === "stone" ? 0.22 : 0.35 });
    const draw = (source: CanvasImageSource) => {
      const { canvas, size } = tiles(t, grout, m, source);
      made.map?.dispose();
      made.map = this.fit(new THREE.CanvasTexture(canvas));
      made.map.repeat.set((REPEAT * 1_000) / size[0], (REPEAT * 1_000) / size[1]);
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

    const shell = JSON.stringify([data.room, data.floor, data.walls, data.floor && mats[data.floor], data.walls && mats[data.walls], data.ceiling && mats[data.ceiling], data.tiling, [data.tiling?.floor?.grout, data.tiling?.walls?.grout, data.parts?.skirting, data.parts?.cornice].map((id) => id && parts[id]?.colour)]);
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
    this.sky.intensity = evening ? 0.16 : 0.75;
    this.scene.environmentIntensity = evening ? 0.12 : 0.42;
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
        const open = turn - 1.15;
        box(run, top, 40, wood, a[0] + (Math.cos(open) * run) / 2, 0, a[1] - (Math.sin(open) * run) / 2, open);
        if (tall > 2_100) box(run, tall - 2_100, 100, paint, x, 2_100, z, turn);
        return;
      }
      // A little longer than its line, so curved pieces and corners close.
      if (p.kind === "solid") return box(run + 60, tall, 100, paint, x, 0, z, turn);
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
      const r = reach(Math.hypot(W, D, H) * 0.95) ;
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
    const [x, z] = [this.camera.position.x / M, this.camera.position.z / M];
    for (const i of items) {
      const e = this.things.get(i.id);
      if (!e || i.y < 300 || i.y + i.h > room.h - 20) continue;
      const near = Math.abs(i.turn % 180) === 90 ? i.w : i.d;
      const by = near / 2 + 60;
      e.group.visible = !((i.z > room.d - by && z > room.d) || (i.z < by && z < 0) || (i.x > room.w - by && x > room.w) || (i.x < by && x < 0));
    }
  }

  private draw() {
    if (!this.frame && this.alive) this.frame = requestAnimationFrame(() => this.tick());
  }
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
