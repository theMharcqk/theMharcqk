export function buildSuggestPayload({ prompt, duration, talking = [], peaks = [], story = false }) {
  return {
    prompt: String(prompt || "").slice(0, 500),
    duration: Number(duration) || 0,
    story: Boolean(story),
    talking: talking.slice(0, 24).map((seg) => ({
      start: Number(seg.start) || 0,
      end: Number(seg.end) || 0,
      score: Number(seg.score) || 0,
    })),
    peaks: peaks.slice(0, 12).map((peak) => ({
      time: Number(peak.time) || 0,
      score: Number(peak.score) || 0,
    })),
  };
}

export function buildSuggestMessages(payload) {
  const system = `You are a fast editor for vertical 9:16 clips that can go viral (TikTok/Reels/Shorts).
Return JSON only:
{"summary":"string","edits":{"captions":boolean,"speed":number,"story":boolean},"clips":[{"start":number,"end":number,"title":"string","reason":"string","keep":true,"role":"hook|tension|payoff","overlay":{"motif":"spark|burst|arrow|flame|comic|glow","hookLine":"string","beatLine":"string","payoffLine":"string","artPrompt":"string"}}]}
Rules:
- Times are seconds within [0, duration]
- Prefer a hook → tension → payoff sequence (1-3 clips). First clip must open like a scroll-stop.
- Prefer 8-15s clips unless the user asks otherwise
- Do not overlap clips
- Use talking/peaks as energy hints, never as a transcript
- Titles are short on-screen captions
- If story is true, overlays are punchy 2-6 word story beats and artPrompt describes a sticker with no letters
- If story is false, still return clips; overlay strings may be empty
- speed is 0.5, 1, 1.25, or 1.5
- Never request the video file`;

  const user = JSON.stringify(payload);
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function parseSuggestResponse(content) {
  const text = String(content || "").trim();
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("AI did not return a clip plan");
  }
  const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
  if (!Array.isArray(parsed.clips)) {
    throw new Error("AI plan missing clips");
  }
  return parsed;
}
