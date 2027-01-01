import { clamp, overlaps, roundMs } from "./time.js";

export const MOTIFS = ["spark", "burst", "arrow", "flame", "comic", "glow"];

const ROLE_MOTIF = {
  hook: "burst",
  tension: "arrow",
  payoff: "spark",
  story: "glow",
};

export function motifForRole(role, index = 0) {
  return ROLE_MOTIF[role] || MOTIFS[index % MOTIFS.length];
}

export function storyAct(localTime, clipDuration) {
  const p = clamp(localTime / Math.max(0.01, clipDuration), 0, 1);
  if (p < 0.22) return { act: "hook", progress: p / 0.22, overall: p };
  if (p > 0.74) return { act: "payoff", progress: (p - 0.74) / 0.26, overall: p };
  return { act: "tension", progress: (p - 0.22) / 0.52, overall: p };
}

export function popScale(t, hold = 0.35) {
  if (t < 0) return 0;
  if (t === 0) return 1;
  if (t < 0.14) return easeOutBack(t / 0.14);
  if (t < hold) return 1;
  return 1;
}

function easeOutBack(t) {
  const c = 1.70158;
  const p = t - 1;
  return 1 + c * p * p * p + c * p * p;
}

export function buildOverlay({ role = "story", title = "", reason = "", index = 0 } = {}) {
  const motif = motifForRole(role, index);
  const hookLine = title || (role === "payoff" ? "The hit" : "Wait for it");
  const beatLine = role === "hook" ? "Scroll-stop" : role === "payoff" ? "The hit" : "The turn";
  const payoffLine = role === "payoff" || role === "story" ? "Watch till the end" : "Hold that thought";
  return {
    motif,
    hookLine: String(hookLine).slice(0, 42),
    beatLine: String(beatLine).slice(0, 42),
    payoffLine: String(payoffLine).slice(0, 42),
    artPrompt: `${motif} sticker illustration, bold flat vector, neon lime and violet on black, no text, viral short-form ${role} beat${reason ? `: ${reason}` : ""}`.slice(0, 220),
  };
}

export function sanitizeOverlay(overlay, seed = {}) {
  const base = buildOverlay(seed);
  const src = overlay && typeof overlay === "object" ? overlay : {};
  return {
    motif: MOTIFS.includes(src.motif) ? src.motif : base.motif,
    hookLine: String(src.hookLine || base.hookLine).slice(0, 42),
    beatLine: String(src.beatLine || base.beatLine).slice(0, 42),
    payoffLine: String(src.payoffLine || base.payoffLine).slice(0, 42),
    artPrompt: String(src.artPrompt || base.artPrompt).slice(0, 220),
  };
}

export function safeIllustrationUrl(url) {
  const value = String(url || "");
  if (value.startsWith("data:image/") && value.length < 1_500_000) return value;
  if (value.startsWith("blob:")) return value;
  return "";
}

export function buildIllustratePayload({ prompt, motif, role } = {}) {
  const safeMotif = MOTIFS.includes(motif) ? motif : "glow";
  const safeRole = ["hook", "tension", "payoff", "story"].includes(role) ? role : "story";
  return {
    prompt: String(prompt || "").slice(0, 220),
    motif: safeMotif,
    role: safeRole,
  };
}

export function pickViralBeats({ duration, peaks = [], talking = [], windowSec = 9, count = 3 } = {}) {
  const max = Math.max(0, duration || 0);
  if (max < 0.8) return [];

  if (max < 14) {
    return [
      {
        start: 0,
        end: roundMs(max),
        score: 1,
        role: "story",
        title: "Viral story",
        reason: "Hook, turn, and payoff in one tight clip",
      },
    ];
  }

  const pool =
    peaks.length > 0
      ? peaks
      : talking.map((seg) => ({
          time: ((Number(seg.start) || 0) + (Number(seg.end) || 0)) / 2,
          score: Number(seg.score) || 0.4,
        }));

  const zones = [
    { role: "hook", from: 0, to: max * 0.4, title: "Hook", reason: "Opens on the highest-energy rise" },
    { role: "tension", from: max * 0.28, to: max * 0.72, title: "The turn", reason: "Builds curiosity before the hit" },
    { role: "payoff", from: max * 0.55, to: max, title: "Payoff", reason: "Closes on the peak that can land" },
  ].slice(0, Math.min(3, Math.max(1, count)));

  const size = Math.min(windowSec, Math.max(6, max / (zones.length + 1)));
  const clips = [];

  for (const zone of zones) {
    const inZone = pool.filter((peak) => {
      const time = Number(peak.time) || 0;
      return time >= zone.from && time <= zone.to;
    });
    const peak = [...inZone].sort((a, b) => (b.score || 0) - (a.score || 0))[0] || {
      time: (zone.from + zone.to) / 2,
      score: 0.45,
    };
    const lead = zone.role === "hook" ? 0.12 : 0.28;
    let start = clamp((Number(peak.time) || 0) - size * lead, 0, Math.max(0, max - size));
    let end = Math.min(max, start + size);
    const next = { start, end, score: Number(peak.score) || 0, role: zone.role };
    if (clips.some((clip) => overlaps(clip, next, 0.55))) {
      start = clamp((Number(peak.time) || 0) - 0.4, zone.from, Math.max(zone.from, max - 6));
      end = Math.min(max, start + Math.min(size, 8));
      next.start = start;
      next.end = end;
      if (clips.some((clip) => overlaps(clip, next, 0.35))) continue;
    }
    clips.push({
      start: roundMs(next.start),
      end: roundMs(next.end),
      score: next.score,
      role: zone.role,
      title: zone.title,
      reason: zone.reason,
    });
  }

  return clips;
}

export function drawStoryOverlay(ctx, { clip, localTime, clipDuration, image } = {}) {
  if (!ctx?.canvas) return;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const overlay = clip?.overlay || buildOverlay(clip || {});
  const { act, progress, overall } = storyAct(localTime, clipDuration);
  const line =
    act === "hook" ? overlay.hookLine : act === "payoff" ? overlay.payoffLine : overlay.beatLine;

  drawVignette(ctx, width, height, 0.22 + overall * 0.1);
  drawMotif(ctx, overlay.motif || motifForRole(act), act, progress, overall, width, height);
  if (image) drawIllustration(ctx, image, act, progress, width, height);
  drawStoryCard(ctx, line, act, progress, width, height);
}

function drawVignette(ctx, width, height, strength) {
  const g = ctx.createRadialGradient(width / 2, height * 0.45, width * 0.15, width / 2, height * 0.5, width * 0.85);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(5,5,8,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

function drawIllustration(ctx, image, act, progress, width, height) {
  const scale = popScale(progress) * (act === "payoff" ? 1.08 : 1);
  if (scale <= 0.01) return;
  const size = Math.min(width, height) * 0.34 * scale;
  const x = width * 0.5 - size / 2;
  const y = height * 0.18;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.drawImage(image, x, y, size, size);
  ctx.restore();
}

function drawStoryCard(ctx, line, act, progress, width, height) {
  const text = String(line || "").trim();
  if (!text) return;
  const scale = popScale(progress, 1);
  if (scale <= 0.02) return;
  const boxW = width - 80;
  const boxH = 92;
  const x = 40;
  const y = height - 168;
  ctx.save();
  ctx.translate(width / 2, y + boxH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-width / 2, -(y + boxH / 2));
  ctx.fillStyle = act === "payoff" ? "rgba(212,255,63,0.92)" : "rgba(12,12,18,0.78)";
  roundRect(ctx, x, y, boxW, boxH, 22);
  ctx.fill();
  ctx.font = "800 34px Sora, ui-sans-serif, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = act === "payoff" ? "#12140a" : "#f3f4f7";
  const lines = wrapStoryLine(ctx, text, boxW - 36);
  lines.forEach((line, i) => {
    const yy = y + boxH / 2 + (i - (lines.length - 1) / 2) * 36;
    ctx.fillText(line, width / 2, yy, boxW - 36);
  });
  ctx.restore();
}

function wrapStoryLine(ctx, text, maxWidth) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function drawMotif(ctx, motif, act, progress, overall, width, height) {
  const cx = width / 2;
  const cy = height * (act === "hook" ? 0.38 : act === "payoff" ? 0.34 : 0.42);
  const pulse = 0.65 + Math.sin(overall * Math.PI * 6) * 0.12;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.strokeStyle = act === "payoff" ? "#d4ff3f" : "#7a5cff";
  ctx.fillStyle = act === "payoff" ? "rgba(212,255,63,0.18)" : "rgba(122,92,255,0.2)";
  ctx.lineWidth = 6;
  if (motif === "burst" || motif === "spark") drawBurst(ctx, 90 + progress * 40, motif === "spark" ? 14 : 10);
  else if (motif === "arrow") drawArrow(ctx, 120);
  else if (motif === "flame") drawFlame(ctx, 70);
  else if (motif === "comic") drawComic(ctx, 88);
  else drawGlow(ctx, 70 + progress * 30);
  ctx.restore();
}

function drawBurst(ctx, radius, spikes) {
  ctx.beginPath();
  for (let i = 0; i < spikes; i += 1) {
    const a = (i / spikes) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : radius * 0.55;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawArrow(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, -size * 0.15);
  ctx.lineTo(size * 0.1, -size * 0.15);
  ctx.lineTo(size * 0.1, -size * 0.4);
  ctx.lineTo(size * 0.55, 0);
  ctx.lineTo(size * 0.1, size * 0.4);
  ctx.lineTo(size * 0.1, size * 0.15);
  ctx.lineTo(-size * 0.5, size * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawFlame(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.bezierCurveTo(size, size * 0.2, size * 0.2, -size, 0, -size * 0.7);
  ctx.bezierCurveTo(-size * 0.2, -size, -size, size * 0.2, 0, size);
  ctx.fill();
  ctx.stroke();
}

function drawComic(ctx, size) {
  roundRect(ctx, -size, -size * 0.45, size * 2, size * 0.9, 18);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.1, size * 0.45);
  ctx.lineTo(-size * 0.35, size * 0.95);
  ctx.lineTo(size * 0.2, size * 0.45);
  ctx.closePath();
  ctx.fill();
}

function drawGlow(ctx, radius) {
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, radius);
  g.addColorStop(0, "rgba(212,255,63,0.55)");
  g.addColorStop(1, "rgba(122,92,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
