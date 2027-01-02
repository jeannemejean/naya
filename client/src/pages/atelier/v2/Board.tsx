// Atelier v2 : « Ta production par étape ». Quatre colonnes au bureau ; au téléphone, des sections
// repliables (les vides fermées). Les publiés sont repliés sous « Prêt / programmé ». Au-dessus,
// une ligne discrète par jour pour les Reels d'essai (jamais des cartes, jamais comptés).
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { COLONNES_BOARD, colonneDuPost, depotVers, type Board as LeBoard, type CarteBoard as Carte, type ColonneBoard, type PostBoard } from "@shared/atelier-board";
import type { ChiffresLinkedin } from "@shared/chiffres-linkedin";
import { CarteBoard, jourCourt } from "./CarteBoard";
import { cn } from "@/lib/utils";

// Glisser-déposer (14 déc. 2026) : souris dès 5 px (un clic ouvre toujours la carte), doigt après un
// appui de 180 ms (le défilement reste libre). La carte change de colonne au lâcher ; Naya enregistre derrière.
function Glissable({ carte, children }: { carte: Carte; children: ReactNode }) {
  const fige = carte.post.externe === true || carte.post.etat === "publie";
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: carte.post.id, data: { carte }, disabled: fige });
  return (
    <div ref={setNodeRef} {...listeners}
      className={cn(!fige && "cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing", isDragging && "opacity-30")}>
      {children}
    </div>
  );
}

function Colonne({ id, enMain, children }: { id: ColonneBoard; enMain: Carte | null; children: (etat: { ref: (n: HTMLElement | null) => void; survol: boolean; permis: boolean; depart: boolean }) => ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const permis = enMain != null && depotVers(enMain.post, id).ok;
  const depart = enMain != null && colonneDuPost(enMain.post) === id;
  return <>{children({ ref: setNodeRef, survol: isOver, permis, depart })}</>;
}

export function Board({ board, actif, occupe = null, avecProjet = false, essaisParJour = {}, choixEnCours = null, onOuvrir, onCocherVideo, onChoisirRemplacement, onDeposer, onMarquerPubliee, linkedin }: {
  board: LeBoard; avecProjet?: boolean; actif: number | null; occupe?: number | null; onOuvrir: (id: number) => void; onCocherVideo: (p: PostBoard, etape: "tourner" | "monter") => void;
  essaisParJour?: Record<string, number>; choixEnCours?: number | null; onChoisirRemplacement?: (idExterne: number, contentId: number | null) => void;
  onDeposer?: (p: PostBoard, vers: ColonneBoard) => void;
  onMarquerPubliee?: (p: PostBoard, publiee: boolean) => void;
  linkedin?: ChiffresLinkedin;
}) {
  const [enMain, setEnMain] = useState<Carte | null>(null);
  const capteurs = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const debut = (e: DragStartEvent) => setEnMain((e.active.data.current as { carte: Carte } | undefined)?.carte ?? null);
  const fin = (e: DragEndEvent) => {
    const carte = (e.active.data.current as { carte: Carte } | undefined)?.carte;
    setEnMain(null);
    if (carte && e.over && onDeposer) onDeposer(carte.post, e.over.id as ColonneBoard);
  };
  const { t, i18n } = useTranslation();
  const essais = Object.entries(essaisParJour).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  const [fermees, setFermees] = useState<Set<ColonneBoard>>(() => new Set(COLONNES_BOARD.filter((c) => board.colonnes[c].length === 0)));
  const [voirPublies, setVoirPublies] = useState(false);
  const basculer = (c: ColonneBoard) => setFermees((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  return (
    <DndContext sensors={capteurs} onDragStart={debut} onDragEnd={fin} onDragCancel={() => setEnMain(null)}>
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
            <Colonne key={c} id={c} enMain={enMain}>{({ ref, survol, permis, depart }) => (
            <section ref={ref} aria-label={libelle} className={cn("colonne-etape min-w-0 rounded-2xl bg-[color:var(--creme-fonce)] p-2 transition-[background-color,box-shadow,opacity] duration-150 sm:p-3",
              permis && "ring-2 ring-[rgb(var(--naya-salvia-rgb)/0.3)]",
              permis && survol && "bg-[color:var(--fond-jour)] ring-[var(--v2-vert)]",
              enMain && !permis && !depart && "opacity-50")}>
              <h3 className="flex items-center justify-between px-1 text-[12px] font-semibold uppercase tracking-wide text-[color:var(--chiffre-doux)]">
                <span>{libelle} <span className="font-normal">· {cartes.length}</span></span>
                <button type="button" onClick={() => basculer(c)} aria-expanded={!ferme} aria-label={t("atelierV2.board.ouvrirColonne", { colonne: libelle })}
                  className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)] lg:hidden">
                  <ChevronDown className={cn("h-4 w-4 transition-transform", !ferme && "rotate-180")} aria-hidden="true" />
                </button>
              </h3>
              <div className={cn("mt-2 space-y-2", ferme && "hidden lg:block")}>
                {cartes.length === 0 && <p className="px-1 py-2 text-[12px] text-muted-foreground">{t("atelierV2.board.vide")}</p>}
                {cartes.map((carte) => (
                  <Glissable key={carte.post.id} carte={carte}>
                    <CarteBoard carte={carte} colonne={c} actif={actif === carte.post.id} occupe={occupe === carte.post.id} avecProjet={avecProjet}
                      choixEnCours={choixEnCours != null && [carte.post, ...carte.declinaisons].some((x) => x.id === choixEnCours)} onOuvrir={onOuvrir} onCocherVideo={onCocherVideo} onChoisirRemplacement={onChoisirRemplacement} onMarquerPubliee={onMarquerPubliee} linkedin={linkedin} />
                  </Glissable>
                ))}
                {c === "pret" && board.publies.length > 0 && (
                  <>
                    <button type="button" onClick={() => setVoirPublies((v) => !v)} aria-expanded={voirPublies}
                      className="min-h-[44px] w-full rounded-lg px-1 text-left text-[12px] text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
                      {voirPublies ? t("atelierV2.board.masquerPublies") : t("atelierV2.board.voirPublies", { count: board.publies.length })}
                    </button>
                    {voirPublies && board.publies.map((carte) => (
                      <CarteBoard key={carte.post.id} carte={carte} colonne="publie" actif={actif === carte.post.id} avecProjet={avecProjet}
                        choixEnCours={choixEnCours != null && [carte.post, ...carte.declinaisons].some((x) => x.id === choixEnCours)} onOuvrir={onOuvrir} onCocherVideo={onCocherVideo} onChoisirRemplacement={onChoisirRemplacement} onMarquerPubliee={onMarquerPubliee} linkedin={linkedin} />
                    ))}
                  </>
                )}
              </div>
            </section>
            )}</Colonne>
          );
        })}
      </div>
    </div>
    <DragOverlay dropAnimation={null}>
      {enMain && (
        <div className="rotate-[1.5deg] cursor-grabbing rounded-xl shadow-xl">
          <CarteBoard carte={enMain} colonne={colonneDuPost(enMain.post)} actif={false} avecProjet={avecProjet} onOuvrir={() => {}} onCocherVideo={() => {}}
            onMarquerPubliee={onMarquerPubliee ? () => {} : undefined} />
        </div>
      )}
    </DragOverlay>
    </DndContext>
  );
}
