import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Les textes anglais restés en dur que Jeanne pouvait voir : ils ne doivent pas revenir. Les dates
// passent par dateUtils (dateCourte, tempsRelatif) et non par la langue du navigateur ou « en-US ».
const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? (/accueil-retire|locales/.test(f.name) ? [] : fichiers(join(d, f.name))) : /\.tsx$/.test(f.name) && !/\.test\./.test(f.name) ? [join(d, f.name)] : []);
const MORTS = /(weekly-progress|schedule-preview|todays-tasks|StuckTasksCard|task-detail-panel)\.tsx$/; // plus affichés nulle part

describe("plus d'anglais en dur à l'écran", () => {
  it.each([
    ["dates au format américain", /toLocaleDateString\((?:\)|undefined|"en-US"|'en-US')|format\([^\n]*'MMM d/],
    ["textes", /Welcome to Naya|Unknown (date|Company)|No email|Why these tasks|Bottleneck:|Next move:|Move to \$|Total tasks generated|>\s*Generated \{|just now|m ago`|title="(Edit|Restore)"|All Articles|typically need at least|Your thoughts, key|Create an app at|Switch language/],
  ])("%s", (_nom, motif) => {
    const trouves = fichiers("client/src").filter((f) => !MORTS.test(f) && motif.test(readFileSync(f, "utf8")));
    expect(trouves).toEqual([]);
  });
});
