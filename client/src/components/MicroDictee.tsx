// Chantier B : dicter au micro du navigateur. Clic → enregistre ; second clic → arrête, envoie
// l'audio à /api/transcribe (Whisper) et rend le texte. Micro refusé ou absent : un message.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatEnregistrement } from "./micro-logique";

type Etat = "pret" | "ecoute" | "transcription";

export function MicroDictee({ onTexte, desactive = false, parler }: { onTexte: (t: string) => void; desactive?: boolean; parler?: string }) {
  const { t, i18n } = useTranslation();
  const dire = parler ?? t("relais.micro.parler");
  const [etat, setEtat] = useState<Etat>("pret");
  const [erreur, setErreur] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const morceaux = useRef<Blob[]>([]);
  const fluxRef = useRef<MediaStream | null>(null);
  const monte = useRef(true);
  // Quitter la page en pleine dictée : le micro se coupe, rien n'est envoyé.
  useEffect(() => () => {
    monte.current = false;
    fluxRef.current?.getTracks().forEach((p) => p.stop());
    if (rec.current?.state === "recording") rec.current.stop();
  }, []);

  const demarrer = async () => {
    setErreur(null);
    const format = typeof MediaRecorder !== "undefined" ? formatEnregistrement((f) => MediaRecorder.isTypeSupported(f)) : null;
    if (!format || !navigator.mediaDevices?.getUserMedia) { setErreur(t("relais.micro.refuse")); return; }
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Page quittée pendant la demande d'autorisation : on coupe tout de suite.
      if (!monte.current) { flux.getTracks().forEach((p) => p.stop()); return; }
      fluxRef.current = flux;
      const r = new MediaRecorder(flux, { mimeType: format });
      morceaux.current = [];
      r.ondataavailable = (e) => { if (e.data.size) morceaux.current.push(e.data); };
      r.onstop = async () => {
        flux.getTracks().forEach((p) => p.stop());
        if (!monte.current) return;
        setEtat("transcription");
        try {
          const corps = new FormData();
          corps.append("audio", new Blob(morceaux.current, { type: format }), "dictee");
          corps.append("langue", i18n.language || "fr");
          const res = await fetch("/api/transcribe", { method: "POST", body: corps, credentials: "include" });
          if (!res.ok) throw new Error(String(res.status));
          const { text } = await res.json();
          if (typeof text === "string" && text.trim()) onTexte(text);
        } catch {
          setErreur(t("relais.erreur"));
        } finally {
          setEtat("pret");
        }
      };
      rec.current = r;
      r.start();
      setEtat("ecoute");
    } catch {
      setErreur(t("relais.micro.refuse"));
    }
  };
  const arreter = () => rec.current?.state === "recording" && rec.current.stop();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={desactive || etat === "transcription"} onClick={etat === "ecoute" ? arreter : demarrer}
        aria-label={etat === "ecoute" ? t("relais.micro.arreter") : dire}
        className={cn("flex h-11 w-11 items-center justify-center rounded-full text-white shadow-sm transition-colors disabled:opacity-50",
          etat === "ecoute" ? "bg-destructive animate-pulse" : "bg-[color:var(--primary)] hover:bg-[color:var(--primaire-fonce)]")}>
        {etat === "transcription" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : etat === "ecoute" ? <Square className="h-4 w-4" aria-hidden /> : <Mic className="h-5 w-5" aria-hidden />}
      </button>
      <span className="text-[13px] text-muted-foreground" aria-live="polite">
        {etat === "ecoute" ? t("relais.micro.ecoute") : etat === "transcription" ? t("relais.micro.transcription") : dire}
      </span>
      {erreur && <p role="alert" className="w-full text-[13px] text-destructive">{erreur}</p>}
    </div>
  );
}
