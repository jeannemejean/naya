// Un curseur au clavier valide un pas à chaque flèche : un seul enregistrement, une fois qu'elle s'arrête
// (ou tout de suite si le réglage se referme).
import { useEffect, useRef } from "react";

export function useDiffere<T>(envoyer: (v: T) => void, delai = 450): { differer: (v: T) => void; oublier: () => void } {
  const attente = useRef<{ v: T; minuterie: ReturnType<typeof setTimeout> } | null>(null);
  const dernier = useRef(envoyer);
  dernier.current = envoyer;
  const oublier = () => { if (attente.current) { clearTimeout(attente.current.minuterie); attente.current = null; } };
  const vider = () => { const a = attente.current; if (a) { oublier(); dernier.current(a.v); } };
  useEffect(() => vider, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { differer: (v) => { oublier(); attente.current = { v, minuterie: setTimeout(vider, delai) }; }, oublier };
}
