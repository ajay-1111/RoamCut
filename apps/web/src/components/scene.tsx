// RoamCut. Author: Ajay Reddy Gopu
/** The South Bank drawing. The wheel turns; people who ask for less motion see it still. */
export function Scene({ className }: { className?: string }) {
  return (
    <svg role="img" aria-label="Drawing of a riverside with a bridge and a big wheel" viewBox="0 0 350 176" preserveAspectRatio="xMidYMid slice" className={className}>
      <path d="M0 0h350v176H0z" fill="#f0dfc8" />
      <circle cx="262" cy="84" r="32" fill="#e6cfae" />
      <path d="M0 112V84h24V66h18v18h20V52h12v32h30v28zM296 112V72h16V58h14v14h24v40z" fill="#2e1f18" />
      <path d="M0 110h350v66H0z" fill="#6b4a36" />
      <g fill="none" stroke="#ffffff" strokeWidth="3">
        <path d="M150 62l-20 48M150 62l20 48" />
        <path d="M196 110c26-28 66-28 92 0" strokeWidth="5" />
        <g style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: 'turn 40s linear infinite' }}>
          <circle cx="150" cy="62" r="44" />
          <path d="M150 18v88M106 62h88M119 31l62 62M181 31l-62 62" />
        </g>
      </g>
      <path d="M20 128h40M90 146h54M226 126h60M238 138h36M246 150h20" stroke="#e6cfae" strokeWidth="4" strokeLinecap="round" style={{ animation: 'drift 5s ease-in-out infinite alternate' }} />
    </svg>
  );
}
