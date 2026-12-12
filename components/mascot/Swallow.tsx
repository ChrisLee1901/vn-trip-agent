import type { MascotState } from "./states";

// App state -> pose file in public/mascot (see docs/MASCOT.md). Each SVG animates itself
// and switches its own motion off under prefers-reduced-motion.
const POSE: Record<MascotState, string> = {
  idle: "fly",
  thinking: "think",
  tool: "think",
  success: "happy",
  error: "oops",
  sleeping: "sleep",
};

/** `greet`: show the waving pose while idle (empty chat, first screen). */
export function Swallow({
  state,
  size = 96,
  greet = false,
}: {
  state: MascotState;
  size?: number;
  greet?: boolean;
}) {
  const pose = greet && state === "idle" ? "hello" : POSE[state];
  return (
    // biome-ignore lint/performance/noImgElement: animated SVG file, next/image would flatten it
    <img
      key={pose}
      src={`/mascot/en-${pose}.svg`}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-testid="mascot"
      data-state={state}
      data-pose={pose}
      width={size}
      height={size}
      className="animate-rise select-none"
    />
  );
}
