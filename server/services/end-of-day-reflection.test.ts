// La question de fin de journée : une seule par jour, même après un redémarrage ou avec deux serveurs.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const messages: any[] = [];
const signaux: any[] = [];
const storage = {
  getActiveUserIds: vi.fn(async () => ["u1"]),
  getUserPreferences: vi.fn(async () => ({ planningStatus: "active" })),
  getTasksInRange: vi.fn(async () => [1, 2, 3].map((id) => ({ id, title: `T${id}`, type: "admin", completed: false }))),
  // Comme Drizzle : `createdAt` est une Date, jamais une chaîne ISO.
  getPendingMessages: vi.fn(async () => messages),
  createPendingMessage: vi.fn(async (m: any) => { messages.push({ ...m, createdAt: new Date() }); }),
  getBehavioralSignals: vi.fn(async () => signaux),
  createBehavioralSignal: vi.fn(async (s: any) => { signaux.push({ ...s, createdAt: new Date() }); }),
  getDayAvailability: vi.fn(async (_u: string, _d: string): Promise<any> => undefined),
};
vi.mock("../storage", () => ({ storage }));
vi.mock("./claude", () => ({ callClaude: vi.fn(async () => "Qu'est-ce qui a bloqué ?"), CLAUDE_MODELS: {} }));

const { runEndOfDayReflection, scheduleEndOfDayReflection } = await import("./end-of-day-reflection");

beforeEach(() => {
  messages.length = 0; signaux.length = 0; vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T22:45:00Z") }); // 23 h 45 à Paris
});
afterEach(() => { vi.useRealTimers(); });

describe("runEndOfDayReflection", () => {
  it("deux passages le même jour : une seule question, un seul motif noté", async () => {
    await runEndOfDayReflection();
    await runEndOfDayReflection();
    expect(storage.createPendingMessage).toHaveBeenCalledTimes(1);
    expect(storage.createBehavioralSignal).toHaveBeenCalledTimes(1);
  });

  it("en vacances : aucune question, aucun motif ; un jour off posé à la main ne change rien", async () => {
    storage.getDayAvailability.mockResolvedValueOnce({ date: "2026-12-15", dayType: "off", notes: "vacances" });
    await runEndOfDayReflection();
    expect(storage.createPendingMessage).not.toHaveBeenCalled();
    expect(storage.createBehavioralSignal).not.toHaveBeenCalled();
    storage.getDayAvailability.mockResolvedValueOnce({ date: "2026-12-15", dayType: "off", notes: null });
    await runEndOfDayReflection();
    expect(storage.createPendingMessage).toHaveBeenCalledTimes(1);
  });

  it("le lendemain : une nouvelle question", async () => {
    await runEndOfDayReflection();
    vi.setSystemTime(new Date("2026-12-16T22:45:00Z"));
    await runEndOfDayReflection();
    expect(storage.createPendingMessage).toHaveBeenCalledTimes(2);
  });

  it("la question attend 23 h 45 à Paris : une tâche faite le soir ne compte pas comme glissée (21 déc. 2026)", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T17:45:00Z") }); // 18 h 45 à Paris
    scheduleEndOfDayReflection();
    await vi.advanceTimersByTimeAsync((4 * 60 + 59) * 60_000); // 23 h 44
    expect(storage.createPendingMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(storage.createPendingMessage).toHaveBeenCalledTimes(1);
    expect(storage.getTasksInRange).toHaveBeenCalledWith("u1", "2026-12-15", "2026-12-15");
  });
});
