// Une barre et, s'il y en a un, le repère de ce qui était prévu. Le chiffre est toujours écrit à côté :
// la barre n'ajoute rien pour un lecteur d'écran.
const pct = (n: number) => `${Math.round(Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0)) * 1000) / 10}%`;

export function Jauge({ part, repere, className = "my-2" }: { part: number; repere?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`relative h-2 rounded bg-[var(--creux)] ${className}`}>
      <span className="absolute inset-y-0 left-0 rounded bg-[var(--jauge)] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: pct(part) }} />
      {repere !== undefined && <span className="absolute -top-1 h-4 w-0.5 bg-[var(--jauge-repere)]" style={{ left: `min(${pct(repere)}, calc(100% - 2px))` }} />}
    </div>
  );
}
