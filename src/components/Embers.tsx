// Decorative rising embers. Fixed values (no Math.random) keep renders stable;
// CSS handles the animation and hides it for reduced-motion users.
const EMBERS = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 2 + ((i * 5) % 4),
  dur: 7 + ((i * 3) % 7),
  delay: -((i * 1.7) % 9),
  dx: ((i % 5) - 2) * 18,
}));

export function Embers({ rise = 760, className = '' }: { rise?: number; className?: string }) {
  return (
    <div aria-hidden className={`ember-field pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {EMBERS.map((e, i) => (
        <span
          key={i}
          className="ember"
          style={
            {
              left: `${e.left}%`,
              width: e.size,
              height: e.size,
              animationDuration: `${e.dur}s`,
              animationDelay: `${e.delay}s`,
              '--dx': `${e.dx}px`,
              '--rise': `-${rise}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
