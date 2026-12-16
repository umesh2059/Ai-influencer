import { NextRequest, NextResponse } from "next/server";
import { submitGeminiGeneration, GeminiGenerationRequest, isQuotaError } from "@/lib/gemini";
import {
  isMockMode,
  mockDelay,
  sampleImageResponse,
  MOCK_IMAGE_MESSAGE,
  QUOTA_FALLBACK_IMAGE_MESSAGE,
} from "@/lib/mock-generation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  // Kept outside try so the quota fallback in catch can use it
  let prompt = "";
  try {
    const body = await req.json();
    const {
      aspect_ratio = "1:1",
      model,
      apiKey,
      user_id,
    } = body;
    prompt = body.prompt;

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json(
        { error: "Prompt is required to generate an influencer image." },
        { status: 400 }
      );
    }

    // Mock mode: return a sample image without calling Gemini (saves API quota)
    if (isMockMode()) {
      await mockDelay();
      return NextResponse.json(sampleImageResponse(prompt, MOCK_IMAGE_MESSAGE, { isMock: true }));
    }

    const effectiveApiKey = apiKey || process.env.GEMINI_API_KEY;

    // Check if API key is provided
    if (!effectiveApiKey) {
      // Return a simulated generation with fallback preview notice
      const simulatedId = `sim-${Date.now()}`;
      return NextResponse.json({
        isSimulated: true,
        message: "No GEMINI_API_KEY configured. Running in high-fidelity preview mode.",
        imageGeneration: {
          id: `${simulatedId}-img`,
          state: "completed",
          output: [{ url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1200&q=85" }],
          model: "gemini-2.0-flash-preview-image-generation",
        },
      });
    }

    const imageParams: GeminiGenerationRequest = {
      prompt,
      aspect_ratio,
      model,
      user_id,
    };
    const imageGen = await submitGeminiGeneration(imageParams, effectiveApiKey);

    return NextResponse.json({
      success: true,
      imageGeneration: imageGen,
    });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const message = error.message;

    // Quota used up: Gemini was tried, so now fall back to a sample (dummy) image
    // instead of an error. The page shows it with a "quota is used up" notice.
    if (isQuotaError(message)) {
      console.warn("Gemini quota exceeded, returning a sample image:", message.split("\n")[0]);
      return NextResponse.json(
        sampleImageResponse(prompt, QUOTA_FALLBACK_IMAGE_MESSAGE, {
          isFallback: true,
          code: "QUOTA_EXCEEDED",
        })
      );
    }

    console.error("Gemini Generation Error:", err);
    return NextResponse.json(
      {
        error: message || "Failed to submit Gemini generation job.",
        details: error.toString(),
      },
      { status: 500 }
    );
  }
}
