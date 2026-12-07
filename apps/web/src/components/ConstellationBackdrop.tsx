export default function ConstellationBackdrop({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 260"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
      preserveAspectRatio="xMidYMid slice"
    >
      {/* Fine dashed constellation arcs */}
      <path
        d="M55 62 L142 98 L228 54 L334 112 L442 66 L540 120"
        stroke="#c6a56b"
        strokeOpacity="0.24"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <path
        d="M142 98 L190 185 L312 198 L334 112"
        stroke="#d9a6a8"
        strokeOpacity="0.2"
        strokeWidth="1"
        strokeDasharray="3 5"
      />
      <path
        d="M442 66 L486 168 L390 214"
        stroke="#c6a56b"
        strokeOpacity="0.18"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      {/* Glowing star dots */}
      {[
        { cx: 55, cy: 62, r: 2.5, fill: '#c6a56b', o: 0.7 },
        { cx: 142, cy: 98, r: 3, fill: '#d9a6a8', o: 0.75 },
        { cx: 228, cy: 54, r: 2, fill: '#c6a56b', o: 0.6 },
        { cx: 334, cy: 112, r: 3.5, fill: '#c6a56b', o: 0.8 },
        { cx: 442, cy: 66, r: 2.5, fill: '#d9a6a8', o: 0.7 },
        { cx: 540, cy: 120, r: 2.5, fill: '#c6a56b', o: 0.65 },
        { cx: 190, cy: 185, r: 2, fill: '#c6a56b', o: 0.5 },
        { cx: 312, cy: 198, r: 2.5, fill: '#d9a6a8', o: 0.6 },
        { cx: 486, cy: 168, r: 2, fill: '#c6a56b', o: 0.55 },
        { cx: 390, cy: 214, r: 2, fill: '#d9a6a8', o: 0.5 },
        { cx: 95, cy: 155, r: 1.5, fill: '#f7f1e8', o: 0.4 },
        { cx: 278, cy: 36, r: 1.5, fill: '#f7f1e8', o: 0.45 },
        { cx: 515, cy: 48, r: 1.5, fill: '#f7f1e8', o: 0.4 },
      ].map((s, idx) => (
        <circle key={idx} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} fillOpacity={s.o} />
      ))}
    </svg>
  )
}
