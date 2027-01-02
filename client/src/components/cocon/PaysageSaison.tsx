// Style aquarelle : le paysage de saison. « grand » traverse l'écran en haut d'Aujourd'hui ; « discret »
// tient dans l'angle d'une page de travail. Une seule peinture est chargée : celle du jour.
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useApparence } from "@/hooks/useApparence";
import { paysageDuJour } from "@shared/saisons";

export function PaysageSaison({ variante }: { variante: "grand" | "discret" }) {
  const { apparence, fuseau } = useApparence();
  const [chargee, setChargee] = useState<string | null>(null);
  const [absente, setAbsente] = useState<string | null>(null);
  if (!apparence.decor) return null;
  const src = `/saisons/aquarelle/${paysageDuJour(apparence, new Date(), fuseau)}.webp`;
  if (absente === src) return null; // le fond uni, sans icône d'image cassée
  return (
    <img
      key={src} src={src} alt="" aria-hidden="true" width={1956} height={880} decoding="async" draggable={false}
      ref={(el) => { if (el?.complete && el.naturalWidth > 0 && chargee !== src) setChargee(src); }}
      onLoad={() => setChargee(src)} onError={() => setAbsente(src)}
      className={cn("paysage-saison", variante === "grand" ? "paysage-grand" : "paysage-discret", chargee === src && "paysage-pret")}
    />
  );
}
