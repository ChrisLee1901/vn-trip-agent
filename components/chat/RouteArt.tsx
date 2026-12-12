// Decorative route: dashed trail, ink drawn over it once, pins dropping in. No data, no meaning.
const pins = [
  [26, 168],
  [150, 112],
  [300, 54],
] as const;

export function RouteArt() {
  return (
    <svg aria-hidden="true" viewBox="0 0 330 210" className="h-full w-full">
      <path
        d="M26 168C70 80 110 190 150 112S270 20 300 54"
        fill="none"
        stroke="var(--line)"
        strokeWidth={2}
        strokeDasharray="2 8"
        strokeLinecap="round"
      />
      <path
        d="M26 168C70 80 110 190 150 112S270 20 300 54"
        pathLength={1}
        strokeDasharray={1}
        fill="none"
        stroke="var(--sea)"
        strokeWidth={3}
        strokeLinecap="round"
        className="animate-ink-draw"
        style={{
          ["--path-length" as string]: 1,
          animationDuration: "1800ms",
          animationDelay: "500ms",
        }}
      />
      {pins.map(([x, y], i) => (
        <g
          key={x}
          className="animate-pin-drop motion-reduce:animate-none"
          style={{
            animationDelay: `${500 + i * 600}ms`,
            transformBox: "fill-box",
            transformOrigin: "center",
          }}
        >
          <circle cx={x} cy={y} r={9} fill="var(--card)" stroke="var(--ink)" strokeWidth={2.5} />
          <circle cx={x} cy={y} r={3.5} fill={i === 2 ? "var(--stamp)" : "var(--sun)"} />
        </g>
      ))}
    </svg>
  );
}
