// L'onglet Stratégie d'un projet : poser, suivre, conclure, selon où il en est.
import type { ProjectDetail } from "../useProjectPage";

export default function OngletStrategie({ projet }: { projet: ProjectDetail }) {
  return <div data-projet={projet.id} />;
}
