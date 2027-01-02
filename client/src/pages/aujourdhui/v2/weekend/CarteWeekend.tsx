// « Le week-end décidé le vendredi » (spec 2026-12-29) : une seule carte en tête d'Aujourd'hui. Le
// serveur dit laquelle ; sans l'option, pendant la lecture ou si elle échoue, rien, pas même un vide.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Choix, Raison, Reponse } from "@shared/weekend";
import { annoncer } from "@/lib/strategies-gestes";
import { apresGeste, faiteAilleurs, prochainEcran, useGesteWeekend, useProjetWeekend, useSuivreTaches, useWeekend, type Chemin, type Issue, type Local } from "@/lib/weekend";
import { ApresReponse, Bilan } from "./Bilan";
import { BTN, GESTES, LIEN_W, Titre, type Decision } from "./commun";
import { Cuisiner } from "./Cuisiner";
import { Decide, Rien } from "./Decide";
import { Flemme, Jour } from "./Jour";
import { MomentSimple } from "./MomentSimple";
import { PropositionProjet } from "./PropositionProjet";
import { Question } from "./Question";
import { Recette } from "./Recette";

export function CarteWeekend({ projets }: { projets: Array<{ id: number; name: string }> }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useWeekend();
  useSuivreTaches();
  const { envoyer, occupe } = useGesteWeekend();
  const [local, setLocal] = useState<Local>({});
  const [plusTard, setPlusTard] = useState(false);
  // Coché dans la journée : la carte le dit et propose la suite, au lieu de disparaître.
  const [vueDAvant, setVueDAvant] = useState(data);
  if (data !== vueDAvant) {
    setVueDAvant(data);
    if (!local.apres && faiteAilleurs(vueDAvant, data)) setLocal({ apres: "bravo" });
  }
  const vue = data?.actif ? data : null;
  const w = vue?.weekend ?? null;
  const idCuisine = vue?.projetCuisine ?? null;

  // Lue dès qu'elle ouvre « Cuisiner » : la question est prête quand le choix est gardé.
  const cuisine = vue?.carte === "question" ? local.choix === "cuisiner" : (vue?.carte === "decide" || vue?.carte === "jour") && w?.choix === "cuisiner";
  const projet = useProjetWeekend(idCuisine, cuisine);
  const ecran = prochainEcran(data, { ...local, proposer: !plusTard && projet.etat?.proposer === true });
  const nom = ecran?.nom ?? null;

  // Le focus va au titre quand l'écran change, si son dernier geste était dans la carte : ni au
  // premier affichage, ni pendant qu'elle écrit ailleurs dans la page.
  const carte = useRef<HTMLElement>(null);
  const dedans = useRef(false);
  const avant = useRef(nom);
  useEffect(() => {
    const suivre = (e: Event) => { dedans.current = !!carte.current?.contains(e.target as Node); };
    document.addEventListener("focusin", suivre);
    document.addEventListener("pointerdown", suivre);
    return () => { document.removeEventListener("focusin", suivre); document.removeEventListener("pointerdown", suivre); };
  }, []);
  useEffect(() => {
    if (avant.current !== nom && avant.current !== null && dedans.current) carte.current?.querySelector<HTMLElement>("[data-titre]")?.focus();
    avant.current = nom;
  }, [nom]);

  // Naya a fini d'écrire : dit à qui n'a pas l'écran sous les yeux.
  const preparation = w?.detail.preparation;
  const ecrivait = useRef(false);
  const [annonce, setAnnonce] = useState("");
  useEffect(() => {
    if (preparation === "en_cours") { ecrivait.current = true; setAnnonce(""); }
    else if (ecrivait.current) { ecrivait.current = false; setAnnonce(t("weekend.pret")); }
  }, [preparation, t]);

  // Un refus sans changement d'écran : la phrase prend le focus, le bouton pressé l'a perdu en se grisant.
  const phrase = useRef<HTMLParagraphElement>(null);
  const { avis } = local;
  useEffect(() => { if (avis && dedans.current) phrase.current?.focus(); }, [avis]);

  if (!vue || !ecran) return null;

  /**
   * Un geste : `ensuite` s'il est passé, sinon la phrase qui dit pourquoi, sur la vue fraîche. Tant que
   * la carte est là, `ensuite` ne change rien à l'écran : posé avant l'envoi, il est prêt quand la vue
   * arrive, et la carte ne disparaît pas entre les deux.
   */
  const faire = async (chemin: Chemin, corps: object, ensuite: Local): Promise<Issue | null> => {
    const avantGeste: Local = { ...local, avis: undefined };
    setLocal(vue.carte ? { ...avantGeste, ...ensuite } : avantGeste);
    const r = await envoyer(chemin, corps);
    if (r) setLocal(apresGeste(chemin, r, avantGeste, ensuite));
    return r;
  };
  const geste = (corps: object, ensuite: Local = {}) => faire("/geste", corps, ensuite);
  const repondre = (reponse: Reponse, apres: Local["apres"], raison?: Raison) => faire("/reponse", { reponse, ...(raison ? { raison } : {}) }, { apres });
  const decider = (d: Decision | { choix: "rien" }) => faire("/decider", d, { vientDeDecider: true });
  const choisir = (c: Choix) => (c === "rien" ? void decider({ choix: "rien" }) : setLocal({ choix: c }));
  const changer = () => void geste({ geste: "changer" });
  const flemme = () => void geste({ geste: "flemme" }, { ...local, avis: undefined });
  const fermer = () => setLocal({});
  const nomProjet = projets.find((p) => p.id === idCuisine)?.name ?? null;

  const repondreProjet = async (oui: boolean) => {
    try {
      await projet.regler.mutateAsync(oui ? "allumer" : "refuser");
      if (oui) annoncer(t, qc, t("weekend.projet.fait"), () => projet.regler.mutateAsync("eteindre"));
    } catch { /* la phrase est dans la carte */ }
  };

  const contenu = () => {
    switch (ecran.nom) {
      case "question": return <Question vue={vue} occupe={occupe} onChoisir={choisir} onPasMaintenant={() => void geste({ geste: "pas_maintenant" }, { retire: "pas_maintenant" })} />;
      case "cuisiner": return <Cuisiner vue={vue} occupe={occupe} onDecider={decider} onRetour={fermer} nomProjet={nomProjet} />;
      case "monde": case "bouger": case "autre": return <MomentSimple key={ecran.nom} choix={ecran.nom} vue={vue} occupe={occupe} onDecider={decider} onRetour={fermer} />;
      case "retire": return (
        <>
          <Titre>{t("weekend.retire.titre")}</Titre>
          <div className={GESTES}>
            <button type="button" className={LIEN_W} disabled={occupe} onClick={() => void geste({ geste: "annuler", cible: "statut" })}>{t("weekend.annuler")}</button>
            {/* Sa place a pu être prise depuis : elle repart de la question. */}
            {vue.peutChanger && <button type="button" className={avis ? BTN : LIEN_W} disabled={occupe} onClick={changer}>{t("weekend.retire.autreMoment")}</button>}
          </div>
        </>
      );
      case "avis": return <button type="button" className={LIEN_W} onClick={fermer}>{t("weekend.fermer")}</button>;
    }
    if (!w) return null;
    switch (ecran.nom) {
      case "projet": return projet.etat && <PropositionProjet etat={projet.etat} nom={nomProjet} occupe={projet.regler.isPending} rate={projet.regler.isError} onRepondre={(oui) => void repondreProjet(oui)} onPlusTard={() => setPlusTard(true)} />;
      case "attente": case "decide": return <Decide vue={vue} w={w} attente={ecran.nom === "attente"} occupe={occupe} onRecette={() => setLocal({ recette: true })} onChanger={changer} />;
      case "rien": return <Rien vue={vue} occupe={occupe} onChanger={changer} />;
      case "jour": return <Jour w={w} aujourdhui={vue.aujourdhui} principale={ecran.principale} occupe={occupe} onRecette={() => setLocal({ recette: true })} onFlemme={flemme} onFait={() => void repondre("fait", "bravo")} onPasCetteFois={() => void geste({ geste: "pas_cette_fois" }, { retire: "pas_cette_fois" })} />;
      case "flemme": return <Flemme occupe={occupe} onFait={() => void repondre("flemme", "bravo")} onRevenir={() => void geste({ geste: "annuler", cible: "flemme" }, { recette: true })} />;
      case "recette": return <Recette vue={vue} w={w} occupe={occupe} onFait={() => void repondre("fait", "bravo")} onFlemme={flemme} onFermer={fermer} />;
      case "bilan": return <Bilan w={w} occupe={occupe} onRepondre={(r) => void repondre(r, r === "pas_fait" ? "pourquoi" : "bravo")} />;
      case "bravo": case "pourquoi": case "note": return (
        <ApresReponse etape={ecran.nom} w={w} projet={idCuisine} occupe={occupe} onRaison={(r) => void repondre("pas_fait", "note", r)}
          onAnnuler={() => void geste({ geste: "annuler", cible: "reponse" })} onFermer={fermer} />
      );
    }
  };

  return (
    <section ref={carte} data-testid="carte-weekend" aria-label={t("weekend.carte")} className="space-y-4 rounded-carte bg-[var(--fond-weekend)] [box-shadow:var(--ombre-carte)] [--contour:var(--contour-fonce)] p-[18px] text-[16px] leading-normal text-foreground sm:p-6">
      {avis && (
        <p ref={phrase} tabIndex={-1} role="alert" className="rounded-champ bg-card px-4 py-3 focus:outline-none">
          {t(avis === "trop_tard" && ecran.nom === "avis" ? "weekend.avis.trop_tardFini" : `weekend.avis.${avis}`)}
        </p>
      )}
      {contenu()}
      <p role="status" className="sr-only">{annonce}</p>
    </section>
  );
}
