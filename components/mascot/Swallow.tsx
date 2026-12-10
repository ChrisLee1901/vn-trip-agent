"use client";

import { MotionConfig, motion, type Variants } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { MascotState } from "./states";

const ease = [0.22, 1, 0.36, 1] as const;
const loop = { repeat: Number.POSITIVE_INFINITY, ease, duration: 1.6 };

const body: Variants = {
  idle: { scale: [1, 1.04, 1], rotate: 0, y: 0, transition: { ...loop, duration: 3 } },
  thinking: { rotate: [0, -8, -8], scale: 1, y: 0, transition: { duration: 0.4, ease } },
  tool: { rotate: 0, scale: 1, y: [0, -2, 0], transition: { ...loop, duration: 0.5 } },
  success: {
    rotate: [0, 360, 0],
    scale: 1,
    y: 0,
    transition: { duration: 0.8, ease, times: [0, 0.999, 1] },
  },
  error: { rotate: 0, scale: [1, 1.1, 1], y: 0, transition: { ...loop, duration: 0.3 } },
  sleeping: { rotate: 0, scale: 1, y: 2, transition: { duration: 0.4, ease } },
};
const wing: Variants = {
  idle: { rotate: 0 },
  thinking: { rotate: 0 },
  tool: { rotate: [0, -25, 0], transition: { ...loop, duration: 0.3 } },
  success: { rotate: 0 },
  error: { rotate: [-6, 6, -6], transition: { ...loop, duration: 0.2 } },
  sleeping: { rotate: 8 },
};
const eye: Variants = {
  idle: { scaleY: [1, 1, 0.1, 1], transition: { ...loop, duration: 4, times: [0, 0.9, 0.95, 1] } },
  thinking: { scaleY: 1 },
  tool: { scaleY: 1 },
  success: { scaleY: 1 },
  error: { scaleY: 1 },
  sleeping: { scaleY: 0.1 },
};
const tail: Variants = {
  idle: { rotate: 0 },
  thinking: { rotate: 0 },
  tool: { rotate: [0, 10, 0], transition: { ...loop, duration: 0.3 } },
  success: { rotate: 0 },
  error: { rotate: [-8, 8, -8], transition: { ...loop, duration: 0.2 } },
  sleeping: { rotate: 0 },
};
const dots: Variants = {
  idle: { opacity: 0 },
  thinking: { opacity: [0.2, 1, 0.2], transition: loop },
  tool: { opacity: 0 },
  success: { opacity: 0 },
  error: { opacity: 0 },
  sleeping: { opacity: [0.2, 1, 0.2], transition: { ...loop, duration: 2.4 } },
};

// Reduced motion: no infinite pulse, just a static mark for thinking/sleeping.
const dotsStatic: Variants = {
  idle: { opacity: 0 },
  thinking: { opacity: 1 },
  tool: { opacity: 0 },
  success: { opacity: 0 },
  error: { opacity: 0 },
  sleeping: { opacity: 1 },
};

const ink = {
  fill: "none",
  stroke: "var(--ink)",
  strokeWidth: 3,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;
const box = { transformBox: "fill-box", transformOrigin: "center" } as const;

// Marks: 6 paths. Z / dots share one path that appears for thinking and sleeping.
export function Swallow({ state, size = 96 }: { state: MascotState; size?: number }) {
  const t = useTranslations("mascot");
  // useReducedMotion does not re-render after hydration, so read the media query ourselves.
  const [reduce, setReduce] = useState(false);
  useEffect(() => setReduce(matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  return (
    <MotionConfig reducedMotion="user">
      <svg
        role="img"
        aria-label={t(state)}
        data-testid="mascot"
        data-state={state}
        width={size}
        height={size}
        viewBox="0 0 96 96"
      >
        <motion.g variants={body} animate={state} style={box}>
          <path d="M20 52C20 36 36 30 52 34C64 37 72 46 70 56C64 64 36 68 20 52Z" {...ink} />
          <motion.g variants={wing} style={{ ...box, transformOrigin: "50% 100%" }}>
            <path d="M42 38C46 24 58 16 74 14C70 28 62 36 52 42" {...ink} />
          </motion.g>
          <motion.g variants={tail} style={{ ...box, transformOrigin: "80% 0%" }}>
            <path d="M20 52L6 66L26 60M6 66L10 76" {...ink} />
          </motion.g>
          <motion.g variants={eye} style={box}>
            <path d="M58 42v3" {...ink} />
          </motion.g>
          <path d="M62 50h.01" {...ink} stroke="var(--stamp)" strokeWidth={5} />
        </motion.g>
        <motion.path
          key={String(reduce)}
          variants={reduce ? dotsStatic : dots}
          animate={state}
          d="M72 20h.01M80 14h.01M88 8h.01"
          {...ink}
        />
      </svg>
    </MotionConfig>
  );
}
