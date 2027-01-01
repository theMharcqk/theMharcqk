import type { Config } from "@netlify/functions";
import { GoogleGenAI } from "@google/genai";
import { MAX_ILLUSTRATE_BODY, isSameOrigin } from "../../src/lib/origin.js";
import { buildIllustratePayload } from "../../src/lib/story.js";

export default async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("", { status: 204, headers: headers() });
  }
  if (req.method !== "POST") {
    return Response.json({ error: "POST only" }, { status: 405, headers: headers() });
  }
  if (!isSameOrigin(req.url, req.headers.get("origin"))) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: headers() });
  }

  let body: { prompt?: string; motif?: string; role?: string };

  try {
    const raw = await req.text();
    if (raw.length > MAX_ILLUSTRATE_BODY) {
      return Response.json({ error: "Payload too large" }, { status: 413, headers: headers() });
    }
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400, headers: headers() });
  }

  const payload = buildIllustratePayload(body);
  const key = Netlify.env.get("GEMINI_API_KEY") || Netlify.env.get("NETLIFY_AI_GATEWAY_KEY");
  if (!key) {
    return Response.json(
      { error: "AI gateway unavailable", fallback: true },
      { status: 503, headers: headers() },
    );
  }

  try {
    const ai = new GoogleGenAI({});
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: `Square sticker illustration, bold flat vector, ${payload.motif} motif, neon lime and violet, transparent or black background, no text, no letters, no watermark, simple silhouette for a ${payload.role} beat: ${payload.prompt || payload.motif}`,
    });

    const imagePart = response.candidates?.[0]?.content?.parts?.find((part) => part.inlineData);
    const data = imagePart?.inlineData?.data;
    const mimeType = imagePart?.inlineData?.mimeType || "image/png";
    if (!data) {
      return Response.json({ error: "No illustration", fallback: true }, { status: 503, headers: headers() });
    }

    return Response.json({ mimeType, data }, { headers: headers() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Illustrate failed";
    return Response.json({ error: message, fallback: true }, { status: 503, headers: headers() });
  }
};

function headers() {
  return { "Cache-Control": "no-store" };
}

export const config: Config = {
  path: "/api/illustrate",
  method: ["POST", "OPTIONS"],
};
