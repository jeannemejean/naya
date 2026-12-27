// L'onglet Stratégie d'un projet : poser, suivre, conclure, selon où il en est.
import { useTranslation } from "react-i18next";
import { GRIS, LIEN } from "@/components/strategies/formes";
import { useStrategie } from "@/lib/strategies";
import type { ProjectDetail } from "../useProjectPage";
import Suivre from "./Suivre";

export default function OngletStrategie({ projet }: { projet: ProjectDetail }) {
  const { t } = useTranslation();
  const { data: vue, isPending, refetch } = useStrategie(projet.id);
  if (vue?.statut === "en_cours") return <Suivre projectId={projet.id} vue={vue} />;
  if (vue) return null;
  if (isPending) return <p role="status" className={GRIS}>{t("common.loading")}</p>;
  return <div><p>{t("strategies.suivre.echec")}</p><button type="button" className={LIEN} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button></div>;
}
