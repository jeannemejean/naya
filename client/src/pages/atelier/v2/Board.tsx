// Atelier v2 : « Ta production par étape ». Quatre colonnes au bureau ; au téléphone, des sections
// repliables (les vides fermées). Les publiés sont repliés sous « Prêt / programmé ». Au-dessus,
// une ligne discrète par jour pour les Reels d'essai (jamais des cartes, jamais comptés).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { COLONNES_BOARD, type Board as LeBoard, type ColonneBoard, type PostBoard } from "@shared/atelier-board";
import { CarteBoard, jourCourt } from "./CarteBoard";
import { cn } from "@/lib/utils";

export function Board({ board, actif, occupe = null, avecProjet = false, essaisParJour = {}, choixEnCours = null, onOuvrir, onCocherVideo, onChoisirRemplacement }: {
  board: LeBoard; avecProjet?: boolean; actif: number | null; occupe?: number | null; onOuvrir: (id: number) => void; onCocherVideo: (p: PostBoard, etape: "tourner" | "monter") => void;
  essaisParJour?: Record<string, number>; choixEnCours?: number | null; onChoisirRemplacement?: (idExterne: number, contentId: number | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const essais = Object.entries(essaisParJour).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  const [fermees, setFermees] = useState<Set<ColonneBoard>>(() => new Set(COLONNES_BOARD.filter((c) => board.colonnes[c].length === 0)));
  const [voirPublies, setVoirPublies] = useState(false);
  const basculer = (c: ColonneBoard) => setFermees((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  return (
    <div className="space-y-2">
      {essais.length > 0 && (
        <ul aria-label={t("atelierV2.board.essaisTitre")} className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12px] text-muted-foreground">
          {essais.map(([jour, n]) => (
            <li key={jour}>{jourCourt(`${jour}T12:00:00Z`, i18n.language)} · {t("atelierV2.board.essaisDuJour", { count: n })}</li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 lg:grid-cols-4">
        {COLONNES_BOARD.map((c) => {
          const cartes = board.colonnes[c];
          const ferme = fermees.has(c);
          const libelle = t(`atelierV2.board.colonnes.${c}`);
          return (
            <section key={c} aria-label={libelle} className="min-w-0 rounded-2xl bg-[#EEE7E2] p-2 sm:p-3">
              <h3 className="flex items-center justify-between px-1 text-[12px] font-semibold uppercase tracking-wide text-[#4B5269]">
                <span>{libelle} <span className="font-normal">· {cartes.length}</span></span>
                <button type="button" onClick={() => basculer(c)} aria-expanded={!ferme} aria-label={t("atelierV2.board.ouvrirColonne", { colonne: libelle })}
                  className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)] lg:hidden">
                  <ChevronDown className={cn("h-4 w-4 transition-transform", !ferme && "rotate-180")} aria-hidden="true" />
                </button>
              </h3>
              <div className={cn("mt-2 space-y-2", ferme && "hidden lg:block")}>
                {cartes.length === 0 && <p className="px-1 py-2 text-[12px] text-muted-foreground">{t("atelierV2.board.vide")}</p>}
                {cartes.map((carte) => (
                  <CarteBoard key={carte.post.id} carte={carte} colonne={c} actif={actif === carte.post.id} occupe={occupe === carte.post.id} avecProjet={avecProjet}
                    choixEnCours={choixEnCours != null && [carte.post, ...carte.declinaisons].some((x) => x.id === choixEnCours)} onOuvrir={onOuvrir} onCocherVideo={onCocherVideo} onChoisirRemplacement={onChoisirRemplacement} />
                ))}
                {c === "pret" && board.publies.length > 0 && (
                  <>
                    <button type="button" onClick={() => setVoirPublies((v) => !v)} aria-expanded={voirPublies}
                      className="min-h-[44px] w-full rounded-lg px-1 text-left text-[12px] text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
                      {voirPublies ? t("atelierV2.board.masquerPublies") : t("atelierV2.board.voirPublies", { count: board.publies.length })}
                    </button>
                    {voirPublies && board.publies.map((carte) => (
                      <CarteBoard key={carte.post.id} carte={carte} colonne="publie" actif={actif === carte.post.id} avecProjet={avecProjet}
                        choixEnCours={choixEnCours != null && [carte.post, ...carte.declinaisons].some((x) => x.id === choixEnCours)} onOuvrir={onOuvrir} onCocherVideo={onCocherVideo} onChoisirRemplacement={onChoisirRemplacement} />
                    ))}
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
