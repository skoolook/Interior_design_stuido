"use client";

import { useSay } from "@/components/say";
import { useEffect, useRef, useState } from "react";

/** Shows a stored GLB, OBJ or STL file: drag to turn, scroll or pinch to zoom. */
export function ModelView({ src, type, name }: { src: string; type: string; name: string }) {
  const t = useSay();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "yes" | "no">("loading");
  const [size, setSize] = useState("");
  useEffect(() => {
    let stop = () => {};
    let dead = false;
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
      const data = await fetch(src).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("missing"))));
      let model: import("three").Object3D;
      if (type === "glb") model = (await new (await import("three/examples/jsm/loaders/GLTFLoader.js")).GLTFLoader().parseAsync(data, "")).scene;
      else {
        const plain = new THREE.MeshStandardMaterial({ color: "#c9b79c", roughness: 0.6, side: THREE.DoubleSide });
        if (type === "stl") {
          const g = new (await import("three/examples/jsm/loaders/STLLoader.js")).STLLoader().parse(data);
          g.computeVertexNormals();
          model = new THREE.Mesh(g, plain);
          // STL files from workshops have z pointing up.
          model.rotation.x = -Math.PI / 2;
        } else {
          model = new (await import("three/examples/jsm/loaders/OBJLoader.js")).OBJLoader().parse(new TextDecoder().decode(data));
          model.traverse((o) => { if (o instanceof THREE.Mesh) o.material = plain; });
        }
      }
      if (dead || !canvas.current) return;
      const el = canvas.current;
      const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const scene = new THREE.Scene();
      scene.environmentIntensity = 0.6;
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const sun = new THREE.DirectionalLight("#fff4e4", 1.1);
      scene.add(model, sun);
      const box = new THREE.Box3().setFromObject(model);
      const [middle, span] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())];
      const far = Math.max(span.x, span.y, span.z);
      if (!(far > 0) || !Number.isFinite(far)) throw new Error("empty");
      const camera = new THREE.PerspectiveCamera(35, 1, far / 500, far * 50);
      camera.position.copy(middle).add(new THREE.Vector3(1.1, 0.9, 1.5).multiplyScalar(far * 1.15));
      sun.position.copy(camera.position);
      const controls = new OrbitControls(camera, el);
      controls.target.copy(middle);
      const draw = () => renderer.render(scene, camera);
      controls.addEventListener("change", draw);
      const fit = () => {
        const { clientWidth: w, clientHeight: h } = el.parentElement!;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        draw();
      };
      const watch = new ResizeObserver(fit);
      watch.observe(el.parentElement!);
      controls.update();
      fit();
      stop = () => {
        watch.disconnect();
        controls.dispose();
        pmrem.dispose();
        renderer.dispose();
      };
      if (type === "glb") setSize([span.x, span.z, span.y].map((n) => n.toFixed(2)).join(" × ") + " m");
      setState("yes");
    })().catch(() => !dead && setState("no"));
    return () => {
      dead = true;
      stop();
    };
  }, [src, type]);
  return (
    <div className="relative h-[60vh] min-h-80 overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60">
      <canvas ref={canvas} role="img" aria-label={t("{a} in 3D. Drag to turn.", { a: name })} className="block h-full w-full touch-none" />
      {state !== "yes" && <p role="status" className="absolute inset-0 grid place-items-center p-8 text-center text-neutral-700">{state === "no" ? t("This model can't be shown here. Download it to open it in your design software.") : t("Opening the model…")}</p>}
      {size && <p className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1.5 text-sm shadow-card">{size}</p>}
    </div>
  );
}
