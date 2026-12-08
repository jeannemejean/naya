import { describe, it, expect } from "vitest";
import { nomAudio } from "./nom-audio";

describe("nomAudio", () => {
  it("audio/webm;codecs=opus → recording.webm", () => expect(nomAudio("audio/webm;codecs=opus")).toBe("recording.webm"));
  it("audio/ogg → recording.ogg ; audio/mpeg → mp3 ; audio/wav → wav ; audio/mp4 → m4a", () => {
    expect(nomAudio("audio/ogg")).toBe("recording.ogg");
    expect(nomAudio("audio/mpeg")).toBe("recording.mp3");
    expect(nomAudio("audio/wav")).toBe("recording.wav");
    expect(nomAudio("audio/mp4")).toBe("recording.m4a");
  });
  it("inconnu ou absent → recording.m4a (l'appli téléphone)", () => {
    expect(nomAudio(undefined)).toBe("recording.m4a");
    expect(nomAudio("application/octet-stream")).toBe("recording.m4a");
  });
});
