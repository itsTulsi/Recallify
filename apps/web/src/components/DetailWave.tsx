/** Layered blue ribbon with fine flowing lines, drawn behind the detail panel's toolbar. */
export function DetailWave() {
  const lines = Array.from({ length: 9 }, (_, i) => ({
    d: `M${20 + i * 14},165 C${170 + i * 10},${132 + i * 5} ${250 + i * 8},${48 + i * 9} ${400 + i * 3},${62 + i * 9} C${520 + i * 4},${74 + i * 8} ${600 + i * 2},${30 + i * 7} 720,${6 + i * 6}`,
    stroke: i % 2 === 0 ? '#FFFFFF' : '#7FA6EE',
    opacity: i % 2 === 0 ? 0.85 : 0.5,
  }));

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 720 170"
      preserveAspectRatio="none"
      className="pointer-events-none absolute right-0 top-0 z-0 h-[118px] w-[min(720px,100%)]"
    >
      <defs>
        <linearGradient id="detail-wave-soft" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#C9DCFB" stopOpacity="0" />
          <stop offset="0.5" stopColor="#C9DCFB" stopOpacity="0.7" />
          <stop offset="1" stopColor="#B4CEF9" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="detail-wave-deep" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#9FC0F8" stopOpacity="0" />
          <stop offset="0.45" stopColor="#9FC0F8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#7FA9F0" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <path
        d="M20,165 C170,132 250,48 400,62 C520,74 600,30 720,6 L720,70 C610,88 540,132 420,124 C310,116 250,170 150,190 Z"
        fill="url(#detail-wave-soft)"
      />
      <path
        d="M150,170 C260,124 340,92 450,78 C550,66 640,46 720,22 L720,96 C640,100 560,124 470,134 C390,142 320,170 250,190 Z"
        fill="url(#detail-wave-deep)"
      />
      {lines.map((line, i) => (
        <path
          key={i}
          d={line.d}
          fill="none"
          stroke={line.stroke}
          strokeOpacity={line.opacity}
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
