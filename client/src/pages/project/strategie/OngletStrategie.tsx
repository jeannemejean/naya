// L'onglet Stratégie d'un projet : poser, suivre, conclure, choisir la suite, selon où il en est.
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useSearch } from "wouter";
import { brouillonEntame } from "@shared/strategie/brouillon";
import type { Brouillon } from "@shared/strategie/types";
import { CARTE, GRIS, LIEN } from "@/components/strategies/formes";
import { lienGeste, useStrategie } from "@/lib/strategies";
import type { ProjectDetail } from "../useProjectPage";
import Conclure from "./Conclure";
import EnPause from "./EnPause";
import Passees from "./Passees";
import Poser from "./Poser";
import Suite from "./Suite";
import Suivre from "./Suivre";

const TITRES = { suivre: "titre-strategie", conclure: "titre-conclure", suite: "titre-suite", poser: "titre-poser" };

export default function OngletStrategie({ projet }: { projet: ProjectDetail }) {
  const { t } = useTranslation();
  const { data: vue, isPending, refetch } = useStrategie(projet.id);
  const [, naviguer] = useLocation(), geste = new URLSearchParams(useSearch()).get("geste");
  const derniere = vue?.passees[0], brouillon = vue?.brouillon as Brouillon | null | undefined;
  const ecran: keyof typeof TITRES | null = !vue ? null : vue.statut === "en_cours" ? (geste === "conclure" ? "conclure" : "suivre")
    : derniere && geste !== "poser" && !(brouillon && brouillonEntame(brouillon)) ? "suite" : "poser";
  // D'un écran à l'autre, la lecture reprend à son titre ; à l'arrivée sur la page, rien ne bouge.
  const avant = useRef<string | null>(null);
  useEffect(() => {
    if (avant.current && ecran && avant.current !== ecran) {
      const titre = document.getElementById(TITRES[ecran]);
      titre?.focus({ preventScroll: true }); titre?.closest("main")?.scrollTo({ top: 0 });
    }
    if (ecran) avant.current = ecran;
  }, [ecran]);
  if (!vue) return isPending ? <p role="status" className={GRIS}>{t("common.loading")}</p>
    : <div><p>{t("strategies.suivre.echec")}</p><button type="button" className={LIEN} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button></div>;
  // En pause, Naya ne prévoit rien : on lit, et on reprend d'abord.
  if (vue.pause) return (
    <div className="space-y-5">
      <EnPause projet={projet} vue={vue} />
      {vue.statut === "en_cours" ? <Suivre projectId={projet.id} vue={vue} /> : vue.passees.length > 0 && <div className={`px-5 sm:px-6 ${CARTE}`}><Passees passees={vue.passees} ouvert /></div>}
    </div>
  );
  if (ecran === "conclure") return <Conclure key={vue.strategie!.id} projectId={projet.id} st={vue.strategie!} aujourdhui={vue.aujourdhui} />;
  if (ecran === "suivre") return <Suivre projectId={projet.id} vue={vue} />;
  if (ecran === "suite") return <Suite projet={projet} vue={vue} derniere={derniere!} poser={() => naviguer(lienGeste(projet.id, "poser"))} />;
  return <Poser key={projet.id} projectId={projet.id} vue={vue} arrive={avant.current !== null && avant.current !== "poser"} />;
}
