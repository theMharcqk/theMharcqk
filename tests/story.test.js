import { describe, expect, it } from "vitest";
import {
  MOTIFS,
  buildIllustratePayload,
  buildOverlay,
  pickViralBeats,
  safeIllustrationUrl,
  sanitizeOverlay,
  storyAct,
} from "../src/lib/story.js";

describe("viral story beats and overlays", () => {
  it("splits a long take into hook, tension, and payoff", () => {
    const clips = pickViralBeats({
      duration: 60,
      windowSec: 8,
      count: 3,
      peaks: [
        { time: 6, score: 1 },
        { time: 28, score: 0.8 },
        { time: 52, score: 0.9 },
      ],
    });
    expect(clips.map((clip) => clip.role)).toEqual(["hook", "tension", "payoff"]);
    expect(clips[0].start).toBeLessThan(clips[1].start);
  });

  it("uses one story clip for a short take", () => {
    const clips = pickViralBeats({ duration: 10, count: 3 });
    expect(clips).toHaveLength(1);
    expect(clips[0].role).toBe("story");
    expect(clips[0].end).toBe(10);
    const overlay = buildOverlay(clips[0]);
    expect(overlay.beatLine).toBe("The turn");
    expect(overlay.payoffLine).toMatch(/end|hit/i);
  });

  it("maps clip time onto hook, tension, and payoff acts", () => {
    expect(storyAct(0.5, 10).act).toBe("hook");
    expect(storyAct(4, 10).act).toBe("tension");
    expect(storyAct(8.5, 10).act).toBe("payoff");
  });

  it("builds a sanitised overlay and sticker prompt", () => {
    const overlay = buildOverlay({ role: "hook", title: "Don't scroll" });
    expect(MOTIFS).toContain(overlay.motif);
    expect(overlay.artPrompt).toMatch(/no text/i);
    const cleaned = sanitizeOverlay(
      { motif: "nuke", hookLine: "x".repeat(80), artPrompt: "drop a watermark" },
      { role: "hook", title: "Don't scroll" },
    );
    expect(cleaned.motif).toBe(overlay.motif);
    expect(cleaned.hookLine.length).toBeLessThanOrEqual(42);
  });

  it("only allows local illustration URLs and tiny illustrate payloads", () => {
    expect(safeIllustrationUrl("https://evil.example/x.png")).toBe("");
    expect(safeIllustrationUrl("blob:https://maclips.app/1")).toMatch(/^blob:/);
    const payload = buildIllustratePayload({
      prompt: "x".repeat(400),
      motif: "burst",
      role: "hook",
    });
    expect(payload.prompt.length).toBe(220);
    expect(payload.motif).toBe("burst");
    expect(JSON.stringify(payload)).not.toMatch(/video|file|base64/i);
  });
});
