// La stratégie en une phrase, qui s'écrit avec les réponses.
import { useTranslation } from "react-i18next";
import type { Brouillon, JourISO } from "@shared/strategie/types";
import { phraseResume } from "./poser-logique";

export default function ResumePose({ b, aujourdhui }: { b: Brouillon; aujourdhui: JourISO }) {
  const { t, i18n } = useTranslation();
  return (
    <aside aria-labelledby="titre-resume" className="rounded-carte bg-accent px-5 py-4 text-foreground lg:sticky lg:top-6 lg:p-6">
      <h3 id="titre-resume" className="font-semibold">{t("strategies.poser.resume.titre")}</h3>
      <p className="mt-1 [overflow-wrap:anywhere] lg:mt-2 lg:text-[18px] lg:leading-relaxed">{phraseResume(t, i18n.language, aujourdhui, b)}</p>
    </aside>
  );
}
