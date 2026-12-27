// L'onglet Stratégie d'un projet : poser, suivre, conclure, selon où il en est.
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { GRIS, LIEN } from "@/components/strategies/formes";
import { useStrategie } from "@/lib/strategies";
import type { ProjectDetail } from "../useProjectPage";
import Poser from "./Poser";
import Suivre from "./Suivre";

export default function OngletStrategie({ projet }: { projet: ProjectDetail }) {
  const { t } = useTranslation();
  const { data: vue, isPending, refetch } = useStrategie(projet.id);
  // La stratégie vient d'être posée : la lecture reprend à son titre.
  const avant = useRef<string>(), statut = vue?.statut;
  useEffect(() => {
    if (avant.current && avant.current !== "en_cours" && statut === "en_cours") document.getElementById("titre-strategie")?.focus();
    if (statut) avant.current = statut;
  }, [statut]);
  if (vue?.statut === "en_cours") return <Suivre projectId={projet.id} vue={vue} />;
  if (vue) return <Poser key={projet.id} projectId={projet.id} vue={vue} />;
  if (isPending) return <p role="status" className={GRIS}>{t("common.loading")}</p>;
  return <div><p>{t("strategies.suivre.echec")}</p><button type="button" className={LIEN} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button></div>;
}
