"use client";

import { useState, type CSSProperties } from "react";
import { cx } from "./ui";

/** An isometric room made of modules. Every shape is a box drawn from its corner, back to front. */
const U = 34;
const pt = (x: number, y: number, z: number) => `${((x - y) * 0.866 * U).toFixed(1)},${(((x + y) * 0.5 - z) * U).toFixed(1)}`;
const quad = (...p: [number, number, number][]) => p.map((c) => pt(...c)).join(" ");
const shade = (v: string, pct: number) => (pct ? `color-mix(in srgb, var(--${v}), #17130f ${pct}%)` : `var(--${v})`);

function Box({ at: [x, y, z], size: [w, d, h], fill }: { at: [number, number, number]; size: [number, number, number]; fill: string }) {
  const [X, Y, Z] = [x + w, y + d, z + h];
  return (
    <>
      <polygon points={quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])} style={{ fill: shade(fill, 0) }} />
      <polygon points={quad([x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])} style={{ fill: shade(fill, 12) }} />
      <polygon points={quad([X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])} style={{ fill: shade(fill, 24) }} />
    </>
  );
}
/** A flat panel on the wall behind (facing +y) or on the left wall (facing +x). */
const Back = ({ x, y, z, w, h, fill, dark = 0 }: { x: number; y: number; z: number; w: number; h: number; fill: string; dark?: number }) => (
  <polygon points={quad([x, y, z], [x + w, y, z], [x + w, y, z + h], [x, y, z + h])} style={{ fill: shade(fill, dark) }} />
);
const Left = ({ x, y, z, d, h, fill, dark = 0 }: { x: number; y: number; z: number; d: number; h: number; fill: string; dark?: number }) => (
  <polygon points={quad([x, y, z], [x, y + d, z], [x, y + d, z + h], [x, y, z + h])} style={{ fill: shade(fill, dark) }} />
);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const SCHEMES = [
  { name: "Oak and ink", vars: { floor: "#d8b98f", wall: "#f2eee8", wood: "#b98a58", soft: "#3b3a3d", accent: "#c9a35c", rug: "#e9e1d4" } },
  { name: "Marble and brass", vars: { floor: "#e6e4e1", wall: "#d9dcdf", wood: "#8f8a86", soft: "#f4f2ef", accent: "#c79a3f", rug: "#bfc4c9" } },
  { name: "Clay and linen", vars: { floor: "#cf9a7b", wall: "#f3e3d6", wood: "#9b5f45", soft: "#e8d8c3", accent: "#b4532f", rug: "#f0e2d0" } },
  { name: "Sage and walnut", vars: { floor: "#a9835f", wall: "#dfe5d9", wood: "#6d4a34", soft: "#8c9f82", accent: "#d4b36a", rug: "#e7e6d8" } },
];

export function Room() {
  const [pick, setPick] = useState(0);
  const scheme = SCHEMES[pick];
  const style = Object.fromEntries(Object.entries(scheme.vars).map(([k, v]) => [`--${k}`, v])) as CSSProperties;
  const step = (n: number) => ({ className: "module", style: { animationDelay: `${n * 90}ms` } });
  return (
    <div style={style}>
      <svg viewBox="-262 -178 524 462" role="img" aria-label={`A modular living room in ${scheme.name.toLowerCase()}`} className="room mx-auto w-full max-w-2xl">
        <g {...step(0)}>
          <Box at={[0, 0, -0.3]} size={[8, 8, 0.3]} fill="floor" />
          {range(8).flatMap((x) =>
            range(4).map((y) => {
              const from = y * 2 - (x % 2);
              const a = Math.max(0, from);
              return (
                <polygon key={`${x}-${y}`} points={quad([x, a, 0], [x + 1, a, 0], [x + 1, from + 2, 0], [x, from + 2, 0])} style={{ fill: shade("floor", ((x * 3 + y * 5) % 4) * 3) }} />
              );
            }),
          )}
        </g>
        {/* Walls go up panel by panel. */}
        {range(4).map((n) => (
          <g key={`b${n}`} {...step(2 + n)}>
            <Back x={n * 2} y={0} z={0} w={2} h={5} fill="wall" dark={n % 2 ? 7 : 4} />
          </g>
        ))}
        {range(4).map((n) => (
          <g key={`l${n}`} {...step(3 + n)}>
            <Left x={0} y={n * 2} z={0} d={2} h={5} fill="wall" dark={n % 2 ? 15 : 12} />
          </g>
        ))}
        <g {...step(7)}>
          {/* Window, and the light it throws on the floor. */}
          <Left x={0} y={4.6} z={1.7} d={2.6} h={2.4} fill="wood" />
          <polygon points={quad([0, 4.75, 1.85], [0, 5.82, 1.85], [0, 5.82, 3.95], [0, 4.75, 3.95])} fill="#cfe4f2" />
          <polygon points={quad([0, 5.98, 1.85], [0, 7.05, 1.85], [0, 7.05, 3.95], [0, 5.98, 3.95])} fill="#dcecf6" />
          <polygon points={quad([1.2, 5.2, 0], [4.6, 6.2, 0], [4.6, 7.9, 0], [1.2, 6.9, 0])} fill="#fff" opacity="0.22" />
          {/* Art */}
          <Left x={0} y={1.3} z={2.5} d={2} h={1.5} fill="soft" dark={10} />
          <Left x={0} y={1.42} z={2.62} d={1.76} h={1.26} fill="rug" />
          <Left x={0} y={1.9} z={2.62} d={0.8} h={0.7} fill="accent" />
        </g>
        {/* Shelving: six identical modules. */}
        {range(6).map((n) => {
          const [x, z] = [3.6 + (n % 3) * 1.4, Math.floor(n / 3) * 1.4];
          return (
            <g key={`s${n}`} {...step(8 + n)}>
              <Box at={[x, 0, z]} size={[1.4, 1, 1.4]} fill="wood" />
              <Back x={x + 0.12} y={1} z={z + 0.12} w={1.16} h={1.16} fill="wood" dark={n === 1 || n === 3 ? 4 : 48} />
              {n === 0 && range(4).map((b) => <Back key={b} x={x + 0.22 + b * 0.2} y={1} z={z + 0.12} w={0.16} h={0.75 - (b % 2) * 0.14} fill={["accent", "rug", "soft", "wall"][b]} />)}
              {n === 4 && range(3).map((b) => <Back key={b} x={x + 0.55 + b * 0.2} y={1} z={z + 0.12} w={0.16} h={0.8 - (b % 2) * 0.18} fill={["rug", "accent", "wall"][b]} />)}
              {n === 5 && <Back x={x + 0.4} y={1} z={z + 0.12} w={0.5} h={0.6} fill="accent" />}
              {(n === 1 || n === 3) && <Back x={x + 0.62} y={1} z={z + 0.95} w={0.16} h={0.08} fill="accent" />}
              {n === 2 && <Back x={x + 0.3} y={1} z={z + 0.12} w={0.7} h={0.45} fill="rug" />}
            </g>
          );
        })}
        <g {...step(14)}>
          <Box at={[2.1, 2.2, 0]} size={[4.9, 4.4, 0.06]} fill="rug" />
        </g>
        {/* Sofa: three seats that click together. */}
        <g {...step(15)}>
          <Box at={[0.3, 1.5, 0]} size={[1.9, 0.5, 1.15]} fill="soft" />
        </g>
        {range(3).map((n) => (
          <g key={`c${n}`} {...step(16 + n)}>
            <Box at={[0.3, 2 + n * 1.3, 0]} size={[0.5, 1.28, 1.5]} fill="soft" />
            <Box at={[0.8, 2 + n * 1.3, 0]} size={[1.4, 1.28, 0.5]} fill="soft" />
            <Box at={[0.8, 2.03 + n * 1.3, 0.5]} size={[1.45, 1.22, 0.24]} fill="soft" />
            {n !== 1 && <Box at={[0.85, 2.3 + n * 1.3, 0.74]} size={[0.25, 0.75, 0.6]} fill="accent" />}
          </g>
        ))}
        <g {...step(19)}>
          <Box at={[0.3, 5.9, 0]} size={[1.9, 0.5, 1.15]} fill="soft" />
        </g>
        <g {...step(20)}>
          <Box at={[3.7, 3.4, 0.06]} size={[0.9, 1.2, 0.7]} fill="wood" />
          <Box at={[4.6, 3.4, 0.06]} size={[0.9, 1.2, 0.45]} fill="accent" />
        </g>
        <g {...step(21)}>
          <Box at={[6.7, 5.9, 0]} size={[0.8, 0.8, 0.8]} fill="wall" />
          {[[-9, -20, 13], [9, -24, 14], [0, -40, 15], [-14, -36, 10], [14, -42, 10]].map(([dx, dy, r], n) => {
            const [cx0, cy0] = pt(7.1, 6.3, 0.8).split(",").map(Number);
            return <circle key={n} cx={cx0 + dx} cy={cy0 + dy} r={r} fill={["#5f7d58", "#6f8f66", "#7d9d73", "#587352", "#8aa97f"][n]} />;
          })}
        </g>
        <g {...step(22)}>
          <line x1={0} y1={-170} x2={0} y2={-52} stroke="#17130f" strokeWidth="1.5" className="lamp-cord" />
          <path d="M-24-34q0-20 24-20t24 20z" style={{ fill: "var(--accent)" }} />
          <ellipse cx="0" cy="-34" rx="24" ry="6" fill="#fff3cf" />
        </g>
      </svg>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3" role="group" aria-label="Change the finish">
        {SCHEMES.map((s, n) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={n === pick}
            aria-label={s.name}
            onClick={() => setPick(n)}
            className={cx("press grid h-11 w-11 place-items-center rounded-full border-2", n === pick ? "border-neutral-900" : "border-transparent hover:border-neutral-300")}
          >
            <span
              className="h-8 w-8 rounded-full ring-1 ring-black/10"
              style={{ background: `conic-gradient(from 45deg, ${s.vars.soft} 0 33%, ${s.vars.accent} 0 66%, ${s.vars.floor} 0)` }}
            />
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-sm text-neutral-600" aria-live="polite">{scheme.name}</p>
    </div>
  );
}
