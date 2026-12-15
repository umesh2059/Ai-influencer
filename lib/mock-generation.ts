/**
 * Mock (dummy) generation mode.
 *
 * Set MOCK_GENERATION=true in .env to make /api/gemini/generate and /api/gemini/video
 * return sample media instead of calling Google. Nothing is sent to Gemini, so no quota is used.
 * Set it to false (or remove it) once you have a paid API key.
 */

export function isMockMode(): boolean {
  return process.env.MOCK_GENERATION === "true";
}

const unsplash = (id: string) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=85`;

// Sample influencer-style photos (same Unsplash images the app already uses for presets)
const MOCK_IMAGES = [
  "1534528741775-53994a69daeb",
  "1494790108377-be9c29b29330",
  "1544005313-94ddf0286df2",
  "1509631179647-0177331693ae",
  "1517841905240-472988babdf9",
  "1524504388940-b1c1722653e1",
  "1506794778202-cad84cf45f1d",
  "1507003211169-0a1dd7228f2d",
  "1519085360753-af0119f7cbe7",
  "1539571696357-5a69c17a67c6",
  "1500648767791-00dcc994a43e",
  "1438761681033-6461ffad8d80",
].map(unsplash);

/** Simple string hash, so the same prompt always gets the same sample image. */
function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function pickMockImage(prompt: string): string {
  return MOCK_IMAGES[hash(prompt) % MOCK_IMAGES.length];
}

/** Waits a little so loading spinners and progress bars behave like a real request. */
export function mockDelay(ms = 1500): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const MOCK_IMAGE_MESSAGE =
  "Mock mode is on (MOCK_GENERATION=true), so a sample image is shown. No API quota was used.";
export const MOCK_VIDEO_MESSAGE =
  "Mock mode is on (MOCK_GENERATION=true), so a sample video preview is shown. No API quota was used.";
