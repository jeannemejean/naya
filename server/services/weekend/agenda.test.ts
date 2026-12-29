import { describe, expect, it } from "vitest";
import { fichierAgenda } from "./agenda";

const e = { uid: "weekend-2027-01-09@naya", titre: "Cuisiner", jour: "2027-01-09", heure: "11:00", duree: 90, description: "" };
/** Les lignes logiques : le pliage (CRLF puis espace) est défait. */
const lignes = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");

describe("fichierAgenda", () => {
  it("un événement en UTC, avec un rappel une heure avant", () => {
    const l = lignes(fichierAgenda(e));
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l).toContain("UID:weekend-2027-01-09@naya");
    expect(l).toContain("DTSTART:20270109T100000Z");
    expect(l).toContain("DTEND:20270109T113000Z");
    expect(l).toContain("DTSTAMP:20270109T100000Z");
    expect(l).toContain("BEGIN:VALARM");
    expect(l).toContain("TRIGGER:-PT60M");
    expect(l.slice(-2)).toEqual(["END:VCALENDAR", ""]);
  });
  it("heure d'été", () => {
    expect(lignes(fichierAgenda({ ...e, jour: "2027-07-10" }))).toContain("DTSTART:20270710T090000Z");
  });
  it("toutes les lignes finissent en CRLF", () => {
    expect(fichierAgenda(e).replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
  it("le texte est échappé et ne peut pas fermer l'événement", () => {
    const ics = fichierAgenda({ ...e, titre: "a,b; c\\d\r\nEND:VEVENT", description: "x\ny\rz" });
    const l = lignes(ics);
    expect(l).toContain("SUMMARY:a\\,b\\; c\\\\d\\nEND:VEVENT");
    expect(l).toContain("DESCRIPTION:x\\ny\\nz");
    expect(l.filter((x) => x === "END:VEVENT")).toHaveLength(1);
  });
  it("les autres caractères de contrôle sont retirés", () => {
    const l = lignes(fichierAgenda({ ...e, titre: "a\u0000b\u0007c\u007fd\u0085e" }));
    expect(l).toContain("SUMMARY:abcde");
  });
  it("renvoyé après un changement : porte son numéro de révision", () => {
    expect(lignes(fichierAgenda({ ...e, revision: 2 }))).toContain("SEQUENCE:2");
    expect(lignes(fichierAgenda({ ...e, revision: 0 }))).toContain("SEQUENCE:0");
    expect(fichierAgenda(e)).not.toContain("SEQUENCE");
  });
  it("plie à 75 octets sans couper un caractère", () => {
    const titre = "é🍝".repeat(60);
    const ics = fichierAgenda({ ...e, titre });
    for (const l of ics.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(lignes(ics)).toContain(`SUMMARY:${titre}`);
  });
});
