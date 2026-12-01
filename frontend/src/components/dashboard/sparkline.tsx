"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

const ease = [0.23, 1, 0.32, 1] as const;

/** A small trend line that wipes in from the left. Decorative next to its
 * number, so hidden from assistive tech; the tile states the figures in text.
 * The SVG stretches to the tile (non-uniform scale), so the reveal is a clip
 * rather than pathLength, and the end dot is HTML so it stays round. */
export function Sparkline({ data, color = "var(--viz-1)", height = 36 }: { data: number[]; color?: string; height?: number }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const w = 120;
  const max = Math.max(1, ...data);
  const step = data.length > 1 ? w / (data.length - 1) : w;
  const pts = data.map((v, i) => [i * step, height - 3 - (v / max) * (height - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w},${height} L0,${height} Z`;
  const last = pts[pts.length - 1];
  const key = data.join(",");
  return (
    <div className="relative h-9 w-full" aria-hidden>
      <svg viewBox={`0 0 ${w} ${height}`} className="absolute inset-0 size-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <clipPath id={`c${id}`}>
            <motion.rect key={key} x="-2" y="-4" height={height + 8} initial={reduce ? false : { width: 0 }} animate={{ width: w + 4 }} transition={{ duration: 0.9, ease }} />
          </clipPath>
        </defs>
        <g clipPath={`url(#c${id})`}>
          <path d={area} fill={`url(#g${id})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      {last && (
        <motion.span
          key={key}
          className="absolute size-1.5 rounded-full ring-2 ring-[var(--card)]"
          style={{ left: `${(last[0] / w) * 100}%`, top: `${(last[1] / height) * 100}%`, x: "-50%", y: "-50%", background: color }}
          initial={reduce ? false : { opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.8, duration: 0.25, ease }}
        />
      )}
    </div>
  );
}
