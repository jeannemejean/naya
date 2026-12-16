import { describe, it, expect } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { corpsJsonSain, fetchCorpsSain } from "./texte-sain";

const EMOJI = "🚀";
const COUPE = `Lancement ${EMOJI}`.slice(0, -1); // l'emoji est coupé en deux, comme un .slice(0, n) malheureux

describe("corpsJsonSain", () => {
  it("retire une moitié d'emoji : le corps redevient un JSON que l'API accepte", () => {
    const corps = JSON.stringify({ t: COUPE });
    expect(corps).toContain("\\ud83d"); // le défaut d'origine
    const sain = corpsJsonSain(corps);
    expect(sain).not.toMatch(/\\ud[89a-f]/);
    expect(JSON.parse(sain)).toEqual({ t: "Lancement " });
  });

  it("retire aussi la seconde moitié (texte coupé au début)", () => {
    expect(JSON.parse(corpsJsonSain(JSON.stringify(`${EMOJI} bravo`.slice(1))))).toBe(" bravo");
  });

  it("laisse intacts les emojis entiers, les accents, et un « \\ud83d » écrit en toutes lettres", () => {
    const valeur = { a: `Été ${EMOJI}${EMOJI}`, b: "le code \\ud83d s'écrit ainsi", c: "\\\\ud83d" };
    const corps = JSON.stringify(valeur);
    expect(corpsJsonSain(corps)).toBe(corps);
    expect(JSON.parse(corpsJsonSain(corps))).toEqual(valeur);
  });
});

describe("client Anthropic", () => {
  it("n'envoie jamais de moitié d'emoji, dans le système comme dans les messages", async () => {
    let recu = "";
    const faux = async (_u: any, init: any) => {
      recu = String(init?.body ?? "");
      return new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const client = new Anthropic({ apiKey: "test", fetch: fetchCorpsSain(faux as any) });
    await client.messages.create({ model: "x", max_tokens: 1, system: COUPE, messages: [{ role: "user", content: COUPE }] });
    expect(recu).not.toMatch(/\\ud[89a-f]/);
    const envoye = JSON.parse(recu);
    expect(envoye.system).toBe("Lancement ");
    expect(envoye.messages[0].content).toBe("Lancement ");
  });
});
