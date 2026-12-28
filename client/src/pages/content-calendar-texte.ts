// « Générer par IA » dans la fenêtre du calendrier. Un post qui existe passe par la rédaction de
// l'atelier (son idée, son format, sa marque) ; un nouveau post part du sujet écrit, ou laisse Naya
// choisir. Rien n'est enregistré ici : le texte revient au formulaire.
export interface TexteGenere { body: string; title?: string; intent?: string }

export async function demanderTexte({ postId, projectId, form }: {
  postId: number | null; projectId: number | null;
  form: { title: string; body: string; platform: string; goal: string; pillar: string };
}): Promise<TexteGenere> {
  const res = await fetch(postId != null ? `/api/atelier/posts/${postId}/proposer` : "/api/content/generate", {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(postId != null
      ? { texte: form.body, titre: form.title }
      : { platform: form.platform, goal: form.goal, pillar: form.pillar || undefined, topic: form.title.trim() || undefined, projectId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || "redaction_failed");
  if (typeof data?.body !== "string" || !data.body.trim()) throw new Error("redaction_failed");
  if (postId != null) return { body: data.body };
  return { body: data.body, intent: data.intent || "", ...(!form.title.trim() && data.title ? { title: String(data.title) } : {}) };
}
