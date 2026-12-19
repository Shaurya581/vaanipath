// Leaf axes start at the stem. The second half of each blade is in shade.
function Leaf({ x, y, angle, size }: { x: number; y: number; angle: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
      <path fill="#70b35c" d="M0 0Q13-35 65 0Q23 32 0 0" />
      <path fill="#258263" d="M0 0Q31-4 65 0Q23 32 0 0" />
      <path
        stroke="#f5f3c4"
        strokeWidth="1.1"
        d="M0 0Q31-4 61 0M16-1l8-10M29-2l8-8M42-2l5-4M16-1l9 10M30-2l8 9M42-1l6 5"
      />
    </g>
  );
}

export function PlantDiagram() {
  return (
    <svg
      viewBox="0 0 250 145"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      className="plant"
    >
      <circle cx="42" cy="33" r="14" fill="#ffbf27" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d="M42 12v-5"
          stroke="#efa600"
          strokeWidth="2"
          transform={`rotate(${i * 30} 42 33)`}
        />
      ))}
      <g stroke="#c28508" strokeWidth="1.7">
        <path d="M67 39l22 8-3-6m3 6-7 2M62 50l15 11-2-6m2 6-7 1" />
      </g>
      <path
        d="M127 110Q133 81 122 34M128 91l-18-13M128 77l16-16M127 59l-12-9"
        stroke="#247053"
        strokeWidth="3"
      />
      <Leaf x={123} y={39} angle={-60} size={0.65} />
      <Leaf x={116} y={51} angle={-145} size={0.71} />
      <Leaf x={141} y={65} angle={-24} size={0.98} />
      <Leaf x={111} y={79} angle={-160} size={0.93} />
      <Leaf x={129} y={92} angle={-6} size={0.76} />
      <path fill="#dab58a" d="M40 110q37-3 62-7t51 1 55 6q-57 16-168 0" />
      <path
        stroke="#995d35"
        strokeWidth="1.6"
        d="M39 110h172m-84-6q-2 9 3 16t-1 20m-2-31-14 10-26 5m28-6-7 13-7 3m26-22 17 3 17 11 12 1m-42-7 10 13m-11-12-9 13"
      />
      <g stroke="#187971" strokeDasharray="3 4" strokeWidth="1.6">
        <path d="M229 24q-3 12-23 19M28 75q13 13 37 12" />
      </g>
      <path stroke="#187971" strokeWidth="2" d="M210 36l-5 8 9 1M58 82l8 5-7 5" />
    </svg>
  );
}
