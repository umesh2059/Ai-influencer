# Dev Notes: Bug Fixes & Features (Study Guide)

A learning log of the problems fixed and features added to Influencer.AI, explained step by step: **what went wrong, why, how it was fixed, and how the code works now.**

For the overall architecture, see [PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md).

---

## Table of Contents

1. [Bug: "Calendar is not defined" after registering](#1-bug-calendar-is-not-defined-after-registering)
2. [Why the error kept showing after the fix (browser cache)](#2-why-the-error-kept-showing-after-the-fix-browser-cache)
3. [Feature: Custom Prompt when creating a model](#3-feature-custom-prompt-when-creating-a-model)
4. [Feature: Clear message when real images can't be generated](#4-feature-clear-message-when-real-images-cant-be-generated)
5. [Bug: Gemini images were read from the wrong field](#5-bug-gemini-images-were-read-from-the-wrong-field)
6. [Known issue: Gemini API key has no image quota](#6-known-issue-gemini-api-key-has-no-image-quota)
7. [How model generation works end-to-end](#7-how-model-generation-works-end-to-end)
8. [How these were tested](#8-how-these-were-tested)
9. [Lessons & debugging checklist](#9-lessons--debugging-checklist)
10. [Open to-dos](#10-open-to-dos)
11. [Bug: Image generation stuck "forever" (Supabase auth deadlock)](#11-bug-image-generation-stuck-forever-supabase-auth-deadlock)
12. [Bug: Red "Console Error" popup for Gemini quota errors](#12-bug-red-console-error-popup-for-gemini-quota-errors)
13. [Feature: AI video generation (Image / Video switch)](#13-feature-ai-video-generation-image--video-switch)
14. [Feature: Sample (dummy) data when the Gemini quota runs out](#14-feature-sample-dummy-data-when-the-gemini-quota-runs-out)
15. [Cleanup: fixing every lint, TypeScript and build warning](#15-cleanup-fixing-every-lint-typescript-and-build-warning)
16. [Bug: "components.ComponentMod.handler is not a function" (stale .next cache)](#16-bug-componentscomponentmodhandler-is-not-a-function-stale-next-cache)

---

## 1. Bug: "Calendar is not defined" after registering

### Symptom

After signing up (or logging in), the app redirects to `/dashboard`, and the page crashed with:

```
Runtime ReferenceError
Calendar is not defined
    at DashboardPage (...)
```

### Root cause: a typo in an import

The dashboard imports its icons from `components/Icons.tsx`. The import had the wrong name:

```tsx
// app/dashboard/page.tsx (BEFORE)
import {
  Sparkles,
  Calendars      // ❌ wrong: Icons.tsx has no export called "Calendars"
  ,              // ❌ stray comma on its own line (harmless, but messy)
  Analytics,
  ...
} from "@/components/Icons";
```

`components/Icons.tsx` exports the icon as **`Calendar`** (singular):

```tsx
export const Calendar = ({ className = "", size = 24, ...props }: IconProps) => ( ... );
```

Later, the sidebar menu used `Calendar`:

```tsx
{ id: "calendar", label: "Calendar", icon: Calendar },
```

So the code **used** a name (`Calendar`) that it never **imported**. When React rendered the dashboard and reached that line, JavaScript couldn't find the variable and threw `ReferenceError: Calendar is not defined`.

### Why it showed up "when registering a new user"

The bug wasn't really about registration. Registering sends you to `/dashboard`, and **any** logged-in user opening the dashboard would crash. New users just hit it first.

### The fix

```tsx
// app/dashboard/page.tsx (AFTER)
import {
  Sparkles,
  Calendar,      // ✅ matches the export in Icons.tsx
  Analytics,
  ...
} from "@/components/Icons";
```

Committed as `ff95f51 fix calendar icon import on dashboard`.

### Key concept: named imports must match exactly

With `export const Calendar`, you must write `import { Calendar }`. The name is case-sensitive and must match exactly. `Calendars`, `calendar` or `CalendarIcon` will not work unless you rename it: `import { Calendar as CalendarIcon }`.

### How you could have caught it earlier

TypeScript reports this kind of mistake before you ever open the browser:

```bash
npx tsc --noEmit
# error TS2724: '"@/components/Icons"' has no exported member named 'Calendars'. Did you mean 'Calendar'?
```

In VS Code it also appears as a **red underline** on `Calendars`. Make it a habit to check the Problems panel (`Ctrl + Shift + M`).

---

## 2. Why the error kept showing after the fix (browser cache)

### Symptom

Even after the fix was saved and committed, the same error (same file, same line `3676:19`) kept appearing.

### Investigation (what was checked)

| Check | Result |
|---|---|
| Source file `app/dashboard/page.tsx` | ✅ Correct `Calendar` import |
| Other files using `Calendar` (`Features.tsx`, `PostSchedulerSimulator.tsx`) | ✅ Imported correctly |
| How many dev servers are running | ✅ Only one, on port 3000 |
| The compiled JS the server actually sends (downloaded with `curl`) | ✅ Contains the fixed code |
| Opened the dashboard in a separate, clean headless Chrome | ✅ Loads with no errors |

### Root cause: the browser was running old JavaScript

- **Old code** compiled to `icon: Calendar`, a bare variable that doesn't exist and throws `ReferenceError`.
- **New code** compiles to `icon: Icons["Calendar"]`, a property lookup that **cannot** throw "Calendar is not defined".

So if you still see that exact message, the browser **must** be running the old code. The open tab had loaded the broken JavaScript before the fix, and a redirect after sign-up doesn't force a fresh download.

### How to fix stale code in the browser

1. Close the browser window completely (not just the tab).
2. Test in an **incognito/private window** (`Ctrl + Shift + N`). It has no cache.
3. To clean your normal browser: open DevTools (`F12`), go to **Application**, click **Clear site data**, then right-click the reload button and choose **Empty Cache and Hard Reload**.
4. If needed, restart the dev server with a clean build cache:
   ```powershell
   # stop the server with Ctrl + C, then:
   Remove-Item -Recurse -Force .next
   npm run dev
   ```
   `.next/` is just a build cache. Next.js recreates it, and it should never be committed.

### Key concept

> If the code is fixed but the error is **identical** (same message, same line number), suspect a cache or an old tab before suspecting the code.

---

## 3. Feature: Custom Prompt when creating a model

### What it does

On **Models / Studio → Add New Model**, below the existing option chips (gender, body type, skin tone, age, hair, eye color), there is now a **Custom Prompt (optional)** box. The user can describe exactly what they want in the image:

> *"wearing a red leather jacket, standing on a neon-lit Tokyo street at night"*

The prompt is **combined** with the chosen options, so the person still matches the selected features. The prompt only adds the outfit, scene and style.

### UI parts (in `app/dashboard/page.tsx`, inside the `create-model` view)

| Part | What it does |
|---|---|
| `<textarea>` | Where the user types the prompt. Max **500** characters. |
| Character counter | Shows `29/500` and so on, next to the label. |
| 5 quick-idea chips | e.g. **+ Summer dress on a sunny beach**. Clicking fills an empty box, or appends `, summer dress on a sunny beach` to existing text (still capped at 500). |
| Helper text | Explains that the prompt is combined with the options above. |
| Result summary | After generation, the prompt is listed under the attributes (Gender, Body Type, …). |

### State added

```tsx
const [newModelCustomPrompt, setNewModelCustomPrompt] = useState("");
```

It is a normal controlled input: `value={newModelCustomPrompt}` plus `onChange={(e) => setNewModelCustomPrompt(e.target.value)}`. It is cleared when the model is saved with **Add to Active Directory**.

### How the prompt is built (inside `handleGenerateModel`)

```tsx
// A custom prompt describes the scene/outfit, so drop the default studio setting
const customDetails = newModelCustomPrompt.trim();
const setting = customDetails ? "" : "studio ";
const lighting = customDetails ? "natural lighting that matches the scene" : "studio softbox lighting";

const basePersona = `virtual influencer named ${newModelName}. Features: ${newModelGender}, ...
  ${newModelEyeColor} eyes.${customDetails ? ` Scene, outfit and styling: ${customDetails}.` : ""}
  Photorealistic render, ${lighting}, 8k resolution.`;

const portraitPrompt = `Photorealistic 8k ${setting}close-up portrait of a ${basePersona}`;
const fullBodyPrompt = `Photorealistic 8k ${setting}full-body composition of a ${basePersona}`;
```

**Why remove "studio" when there's a custom prompt?** The old prompt always said *"studio softbox lighting"*. If the user asks for *"on a sunny beach"*, the AI gets two conflicting instructions (studio vs. beach) and produces worse images. So:

- **No custom prompt:** the original studio prompt, unchanged.
- **With a custom prompt:** no "studio", and lighting that matches the scene.

### Example: the prompt actually sent to Gemini

Options: Female, Average, Medium skin, Gen Z, Straight hair, Brown eyes, plus the custom prompt *"Summer dress on a sunny beach"*:

```
Photorealistic 8k close-up portrait of a virtual influencer named Test Mia.
Features: Female, Average anatomy, Medium skin tone, Gen Z (18-24), Straight hair,
and Brown eyes. Scene, outfit and styling: Summer dress on a sunny beach.
Photorealistic render, natural lighting that matches the scene, 8k resolution.
```

Two of these are sent in parallel (`Promise.all`): a **portrait** (1:1) and a **full-body** image (3:4).

---

## 4. Feature: Clear message when real images can't be generated

### The problem before

If Gemini failed (no API key, quota exceeded, network error), the code **silently** showed random stock photos from Unsplash. With the custom prompt feature, that would look like *"the app ignored my prompt"*, which is confusing.

### What happens now

A new state holds a message:

```tsx
const [generationNotice, setGenerationNotice] = useState("");
```

After calling the API, the code checks what happened:

| Situation | How it's detected | Message shown (amber box) |
|---|---|---|
| No Gemini API key | API responds with `isSimulated: true` | "No Gemini API key is set, so these are sample images. Add your key in Settings…" |
| Quota / rate limit | Error text matches `quota`, `rate limit` or `429` | "Your Gemini API key has no image-generation quota left. Enable billing in Google AI Studio or try again later…" |
| Any other API error | `data.error` is present | "Gemini couldn't generate every image (*first 160 characters of the error*)…" |
| Network failure | the `catch` block runs | "Couldn't reach the image generator…" |

The message appears in the result panel, above the images. It is reset at the start of each new generation.

**Why the quota message is short:** Google's real quota error is about 15 lines of URLs and metric names. Showing all of it filled the whole panel, so quota errors get a short, human-readable sentence instead.

---

## 5. Bug: Gemini images were read from the wrong field

### Root cause

In `lib/gemini.ts`, the code looked for the image here:

```ts
part.inline_data?.data          // snake_case
part.inline_data.mime_type
```

But the Gemini REST API **responds in camelCase**:

```json
{
  "candidates": [{
    "content": {
      "parts": [{
        "inlineData": { "mimeType": "image/png", "data": "iVBORw0KG..." }2
      }]
    }
  }]
}
```

So even when Gemini successfully generated an image, the code wouldn't find it. It threw `"No image generated in response"`, and the app fell back to stock photos.

### The fix

Accept **both** spellings, preferring camelCase:

```ts
const imagePart = data.candidates?.[0]?.content?.parts?.find(
  (part) => part.inlineData?.data || part.inline_data?.data
);
const imageBase64 = imagePart?.inlineData?.data || imagePart?.inline_data?.data;
const imageMimeType = imagePart?.inlineData?.mimeType || imagePart?.inline_data?.mime_type || "image/png";

if (!imageBase64) {
  throw new Error("No image generated in response");
}

// returned to the browser as a data URL that <img src> can display directly
url: `data:${imageMimeType};base64,${imageBase64}`
```

The `GeminiImageResponse` TypeScript interface was updated to include both `inlineData` and `inline_data`.

### Key concept: base64 data URLs

Gemini returns the image as **base64 text**, not as a link. Formatting it as `data:image/png;base64,<text>` turns it into something an `<img src="...">` tag can show directly, with no file upload or storage needed. (Downside: these strings are large. Saving them permanently would need storage such as Supabase Storage.)

---

## 6. Known issue: Gemini API key has no image quota

While testing, Google returned:

```
You exceeded your current quota ... limit: 0, model: gemini-2.5-flash-preview-image
Quota exceeded for metric: generate_content_free_tier_requests
```

**Meaning:** the API key works, but its **free tier allows 0 image generations** for this model. That's why sample photos appear even though the code is correct.

**How to get real AI images:**
1. Go to Google AI Studio (aistudio.google.com) and enable **billing** for the project that owns the key, **or**
2. Use a different key that has image-generation quota.
3. Put the key in `.env.local` as `GEMINI_API_KEY=...` (restart `npm run dev` after editing), or paste it in **Dashboard → Settings** (stored in the browser's `localStorage` as `gemini_api_key`).

The app now shows this situation itself (see [section 4](#4-feature-clear-message-when-real-images-cant-be-generated)).

---

## 7. How model generation works end-to-end

```
┌─────────────────────────── Browser (app/dashboard/page.tsx) ───────────────────────────┐
│ 1. User picks options + (optional) types Custom Prompt                                 │
│ 2. Clicks "Generate Influencer with Gemini (-50 Credits)" → handleGenerateModel()      │
│      • validates name, checks credits ≥ 50                                             │
│      • builds portraitPrompt + fullBodyPrompt (options + custom prompt)                │
│      • sends 2 POST requests in parallel to /api/gemini/generate                       │
└────────────────────────────────────────┬───────────────────────────────────────────────┘
                                         ▼
┌──────────────────────── Server route (app/api/gemini/generate/route.ts) ──────────────┐
│ 3. Reads { prompt, aspect_ratio, apiKey } from the body                               │
│ 4. Key = key from Settings OR process.env.GEMINI_API_KEY                              │
│      • no key  → returns { isSimulated: true, sample image }                          │
│      • has key → calls submitGeminiGeneration()                                       │
└────────────────────────────────────────┬──────────────────────────────────────────────┘
                                         ▼
┌──────────────────────────────── lib/gemini.ts ────────────────────────────────────────┐
│ 5. POST to generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image     │
│      :generateContent  with response_modalities ["IMAGE", "TEXT"]                     │
│ 6. Finds the image part (inlineData / inline_data) → builds a base64 data URL         │
│ 7. Errors (quota, bad key, …) are thrown → route returns { error } with status 500    │
└────────────────────────────────────────┬──────────────────────────────────────────────┘
                                         ▼
┌─────────────────────────── Back in the browser ───────────────────────────────────────┐
│ 8. If real images came back → show them                                               │
│    Otherwise → random preset photo from INFLUENCER_PRESETS + amber notice explaining why │
│ 9. Deduct 50 credits, show "Generation Success" panel                                 │
│ 10. "Add to Active Directory" saves the model to modelsList (in memory, page state)   │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

**Why go through a server route instead of calling Gemini from the browser?** The API key in `GEMINI_API_KEY` stays on the server. If the browser called Google directly, anyone could open DevTools and steal the key.

---

## 8. How these were tested

1. **Type check:** `npx tsc --noEmit` reported no errors in `app/dashboard/page.tsx` or `lib/gemini.ts`.
2. **Real browser test (automated):** a Playwright script opened headless Chrome against the running dev server (`localhost:3000`) and:
   - logged in with the app's **demo user** (sets `ai_demo_user` in a cookie and in `localStorage`, the same as the "demo access" button), so no real account was created;
   - opened **Models / Studio → Add New Model**, typed a name, clicked the **+ Summer dress on a sunny beach** chip;
   - confirmed the textarea filled in, clicked Generate, and captured the exact prompts sent to `/api/gemini/generate`;
   - took screenshots of the form and the result panel, and confirmed there were no page errors.

   The test script lived in a temporary folder, not in this repo.

---

## 9. Lessons & debugging checklist

**When you see `X is not defined`:**
- [ ] Is `X` imported at the top of the file?
- [ ] Does the import name **exactly** match the export (spelling, singular/plural, capitals)?
- [ ] Run `npx tsc --noEmit` or check the VS Code Problems panel.

**When a fix "doesn't work":**
- [ ] Is the file actually saved? (`git diff` shows your change)
- [ ] Is the error **identical** to before (same line/column)? Then it's probably a cache.
- [ ] Try an incognito window first. It's the fastest way to rule out cache.
- [ ] Is only one dev server running, and are you on the right port?

**When an external API "doesn't work":**
- [ ] Log or show the real error message. Don't hide failures behind fallbacks.
- [ ] Check the API's real response format (camelCase vs. snake_case!).
- [ ] Check quota, billing and API key permissions in the provider's dashboard.

---

## 10. Open to-dos

- **Credits are still deducted when sample photos are shown.** Currently 50 credits are charged even if Gemini failed. Better: charge only when real images are generated.
- **Saved models are not persisted.** `modelsList` lives in React state, so models disappear on page reload. They could be saved to Supabase.
- **Generated images are base64 strings.** They'd need uploading to storage (e.g. Supabase Storage) to be kept long-term.
- Tailwind shows "canonical class" hints (e.g. `bg-gradient-to-r` can be written as `bg-linear-to-r`). These are only style suggestions, not errors.

---

## 11. Bug: Image generation stuck "forever" (Supabase auth deadlock)

### Symptom

With a real (registered) account, clicking **Generate Influencer with Gemini** showed the "Synthesizing Persona" spinner for a very long time, and the result never appeared.

### Step 1: Is Gemini slow? (No)

A test script called Gemini directly with the project's key and timed every call:

| Model | Result | Time |
|---|---|---|
| `gemini-2.5-flash-image` | 429 quota exceeded | 0.4 s |
| `gemini-3.1-flash-lite-image` | 429 quota exceeded | 0.4 s |
| `gemini-3.1-flash-image` | 429 quota exceeded | 0.3 s |
| `gemini-3-pro-image` | 429 quota exceeded | 0.3 s |

The key is valid (listing models works), but it has **no image quota on any model**. Gemini rejects instantly, so the long wait had to be somewhere in **our** code.

### Step 2: What runs after the API call?

```tsx
setGeneratedFullBody(...);
await deductCredits(50);   // ← waits for a Supabase database update
setHasGenerated(true);     // ← result only shown AFTER that finishes
setIsGeneratingModel(false);
```

`deductCredits` updates the `profiles` table in Supabase. For the **demo user** it returns early, which is why the earlier demo-user test didn't catch this. For **real users**, it waits for Supabase, with no timeout.

Supabase itself was healthy (REST and auth both answered in about 0.5 s). So why would the request never finish?

### Step 3: Root cause: a deadlock in `components/AuthProvider.tsx`

```tsx
// BEFORE
supabase.auth.onAuthStateChange(async (event, session) => {
  ...
  if (event === "SIGNED_IN" && session?.user) {
    await upsertProfile(session.user);   // ❌ Supabase call INSIDE the auth callback
  }
});
```

How the deadlock happens:

1. When you register or log in, Supabase fires `SIGNED_IN` and runs this callback **while holding its internal auth lock**.
2. `upsertProfile` calls `supabase.from("profiles")...`. Every query first asks the auth system for the current session, which needs **the same lock**.
3. The callback waits for the query, and the query waits for the lock that the callback holds. **Neither can ever finish.**
4. From then on, **every Supabase request in that tab hangs**, including `deductCredits`. So the spinner never goes away.

> **What is a deadlock?** Two tasks each waiting for the other to finish first. Like two people at a door both saying "after you" forever.

That's also why the project already had workarounds such as a 2-second timeout on `getSession()` and the "Taking longer than expected?" reset button. They treated the symptom; this fixes the cause. Supabase's own docs warn: *don't call other Supabase functions inside `onAuthStateChange`; defer them with `setTimeout`.*

### The fixes

**Fix 1: Defer the Supabase call** (`components/AuthProvider.tsx`). This is the actual root-cause fix:

```tsx
// AFTER
supabase.auth.onAuthStateChange((event, session) => {   // no longer async
  ...
  if ((event === "SIGNED_IN" || event === "USER_UPDATED") && session?.user) {
    const signedInUser = session.user;
    setTimeout(() => {
      upsertProfile(signedInUser);   // ✅ runs AFTER the callback has released the lock
    }, 0);
  }
});
```

`setTimeout(fn, 0)` means "run this as soon as the current work is finished". By then the auth callback has returned and released its lock, so the query can run.

**Fix 2: Don't keep the result hidden behind the database** (`app/dashboard/page.tsx`):

```tsx
setHasGenerated(true);
setIsGeneratingModel(false);
// Saved in the background: a slow database must not keep the result hidden
deductCredits(50);       // no "await"
```

The local credit count still updates instantly (`deductCredits` calls `setProfile` first). Only the database save happens in the background.

**Fix 3: Timeouts on every network wait**, so nothing can hang forever again:

| Where | Timeout | What the user sees if it's hit |
|---|---|---|
| Browser → `/api/gemini/generate` (`page.tsx`) | 90 s (`AbortSignal.timeout(90000)`) | "Image generation took longer than 90 seconds and was stopped…" |
| Server → Google Gemini (`lib/gemini.ts`) | 80 s (`AbortSignal.timeout(80000)`) | Route returns an error, which shows the "couldn't generate" notice |

The server timeout is shorter than the browser's so the server gives up first and can send back a proper error message.

**Fix 4: Progress animation runs *during* generation, not after.** Before, the 5 progress steps (5 × 600 ms = 3 s) started only **after** the images came back, which added 3 s of pure waiting. Now the animation starts at the same time as the requests:

```tsx
const progressAnimation = (async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    setGenerationModelStep(i);
  }
})();                       // starts immediately, not awaited yet

// ... fetch both images ...

await progressAnimation;    // wait only for whatever time is left
```

Total time is now *max(generation, 3 s)* instead of *generation + 3 s*.

### Result

Browser test (dev server, Custom Prompt "Summer dress on a sunny beach"): the result panel appeared after **3.2 s**, with the quota notice explaining why sample images are shown.

### Why you still won't see real AI images

The key has **0 image quota** (see [section 6](#6-known-issue-gemini-api-key-has-no-image-quota)). The code is ready; to get real images, enable **billing** for the key's project in Google AI Studio (aistudio.google.com), or use a key with image quota. With billing on, real images normally take about 5–30 seconds.

### Lessons

- **Test with a real account too.** The demo user skipped the database path, so the bug was invisible in that test.
- **Never `await` a Supabase call inside `onAuthStateChange`.** Defer it with `setTimeout(..., 0)`.
- **Every network call needs a timeout.** `fetch` waits forever by default; `AbortSignal.timeout(ms)` fixes that in one line.
- **Measure before guessing.** Timing each step showed in seconds that Gemini was fast (it failed instantly) and the wait was in our code.

---

## 12. Bug: Red "Console Error" popup for Gemini quota errors

### Symptom

Clicking **Generate Influencer** in the landing-page generator ("Generator Arena") opened Next.js's red error popup:

```
Console Error
You exceeded your current quota ... limit: 0, model: gemini-2.5-flash-preview-image ...
Please retry in 22h1m3s.
    at handleGenerate (components/InteractiveInfluencerGenerator.tsx)
```

### Two separate problems

**Problem A: Google refuses the key (not a code bug).**
`limit: 0` means the free tier allows **zero** image generations for this key. "Retry in 22h" only resets the daily counter, but the limit is still 0, so waiting won't help. The only real fix is enabling **billing** in Google AI Studio (aistudio.google.com) or using a key that has image quota. See [section 6](#6-known-issue-gemini-api-key-has-no-image-quota).

**Problem B: The app handled the refusal badly (code bug).**

1. `app/api/gemini/generate/route.ts` caught Google's error and returned it **as-is** with status **500** ("server crashed"), so the client got Google's 15-line raw message.
2. `components/InteractiveInfluencerGenerator.tsx` then ran `console.error(err)`.
3. **In development, Next.js turns every `console.error` into the red error overlay.** So an error the app was *already handling* (it falls back to a preview image and shows a notification) looked like a crash.

### The fixes

**Fix 1: The API route recognises quota errors** (`app/api/gemini/generate/route.ts`):

```ts
} catch (err: any) {
  const message: string = err?.message || "";

  if (/quota|rate.?limit|RESOURCE_EXHAUSTED|\b429\b/i.test(message)) {
    console.warn("Gemini quota exceeded:", message.split("\n")[0]);
    return NextResponse.json(
      {
        error: "Your Gemini API key has no image-generation quota left. Enable billing in Google AI Studio or use a different key.",
        code: "QUOTA_EXCEEDED",
      },
      { status: 429 }   // 429 = "Too Many Requests", the correct status for quota
    );
  }
  // ...other errors still return 500 as before
}
```

Because this happens **in the route**, all three generators that call `/api/gemini/generate` get the short message:
- landing page → `components/InteractiveInfluencerGenerator.tsx`
- studio → `components/InfluencerStudio.tsx`
- dashboard → `app/dashboard/page.tsx`

**Fix 2: `console.warn` instead of `console.error` for handled failures**, in `InteractiveInfluencerGenerator.tsx` and `InfluencerStudio.tsx`:

```tsx
// console.warn, not console.error: this failure is handled below (preview image +
// notification), and console.error would open the Next.js dev error overlay
console.warn("Gemini generation failed:", err?.message || err);
```

### Key concept: `console.error` vs `console.warn` in Next.js dev

| Call | Shows in browser console | Opens red Next.js overlay (dev only) |
|---|---|---|
| `console.error(...)` | ✅ | ✅ |
| `console.warn(...)` | ✅ (yellow) | ❌ |

Rule of thumb: use `console.error` for **unexpected** bugs you want to notice. Use `console.warn` for **expected** failures the UI already handles (quota limits, offline, user cancelled, …).

### Testing

- Direct call to `/api/gemini/generate`: **HTTP 429 in 0.46 s** with the short JSON message.
- Browser test on the landing page: after clicking **Generate Influencer**, the pink notification appeared in about 1 s, *"Error: Your Gemini API key has no image-generation quota left… Using high-resolution preview."*, the preview image was shown, and **no red overlay** opened.
- The browser still logs one line, `Failed to load resource: 429 (Too Many Requests)`. That's Chrome's own network log for any non-2xx response. It isn't from our code and doesn't open the overlay.

---

## 13. Feature: AI video generation (Image / Video switch)

### Before

There was **no video generation at all**. The generator's data had a `videoUrl` for each style (stock clips from mixkit.co), but nothing used it, and the "📸 Image" badge in the preview header was just a label. (Those stock clips now return **403 Forbidden**, so they can't be relied on.)

### Research: which Google model makes videos?

| Model | Status (Nov 2026) |
|---|---|
| Veo 2 / Veo 3 / Veo 3.1 (`predictLongRunning`) | **Shut down** in the Gemini API on Oct 22, 2026. Calling them returns `404 NOT_FOUND`. |
| **Gemini Omni Flash** (`gemini-omni-1.2-flash`) | ✅ Current video model, used through the **Interactions API** |

Testing the project key against Omni Flash returned:

```
429 too_many_requests: Rate limit exceeded for model gemini-omni-1.2-flash
(limit: 0 requests per day on Free Tier)
```

So, just like images, **video needs billing enabled** on the key. The code is built for the real API and shows a clear message until then.

> 💡 **Lesson:** AI APIs change fast. Always check the provider's *current* docs and test with a real call before writing code. Code written for Veo would have failed with 404.

### How it works

```
Browser (InteractiveInfluencerGenerator.tsx)
  │  user picks 🎬 Video, length (5/10/15s), 9:16 or 16:9, writes prompt
  │  POST /api/gemini/video  { prompt, aspect_ratio, duration, apiKey?, reference_image? }
  ▼
Server route (app/api/gemini/video/route.ts)
  │  • no key           → { isSimulated: true }            (JSON)
  │  • calls generateGeminiVideo()
  │  • success          → raw MP4 bytes, Content-Type: video/mp4
  │  • quota            → 429 { code: "QUOTA_EXCEEDED" }   (JSON)
  │  • model missing    → 503 { code: "MODEL_UNAVAILABLE" }
  │  • too slow         → 504 { code: "TIMEOUT" }
  ▼
lib/gemini-video.ts
     POST https://generativelanguage.googleapis.com/v1beta/interactions
     header  x-goog-api-key: <key>
     body    { model: "gemini-omni-1.2-flash",
               input: "<prompt>"  OR  [ {type:"image", data, mime_type}, {type:"text", text} ],
               response_format: { type: "video", aspect_ratio: "9:16", duration: "5s", resolution: "720p" } }
     answer  steps[] → step.type "model_output" → content[] → { type: "video", data: <base64 MP4> }
```

### New files

**`lib/gemini-video.ts`**
- `generateGeminiVideo(params, apiKey)` builds the request, calls Google, finds the video inside the response, and returns it as a `Buffer`.
- **Image-to-video:** if a `reference_image` is passed, `input` becomes an array `[image, text]`, so the model animates that exact person.
- `findVideoContent()` searches `steps[] → content[]` for the video part. It handles two delivery styles: inline base64 `data`, or a `uri` that is downloaded **on the server** (so the API key never reaches the browser).
- `GeminiVideoError` keeps Google's HTTP status (429, 404, …) so the route can respond correctly.
- The duration is clamped to 3–15 seconds (the model's limits), and Google gets a **280-second** timeout, because videos are slow.
- Google sometimes wraps errors in an **array**: `[{ "error": {...} }]`. The parser handles both shapes. This was found during testing: an invalid key first showed the useless message "Bad Request" instead of "API key not valid".

**`app/api/gemini/video/route.ts`**
- `export const maxDuration = 300;` lets the route run for up to 5 minutes on hosts like Vercel. (Locally there's no limit.)
- It returns the **raw MP4 bytes** instead of JSON with base64 inside. Base64 is about 33% bigger, and video files are large.
- The reference image arrives as a data URL (`data:image/png;base64,...`) and is split with a regex into `mime_type` and `data`.

**Shared helper `isQuotaError()` in `lib/gemini.ts`**, used by both the image and video routes. It also matches the video API's new wording, `too_many_requests` / "Rate limit exceeded".

### UI changes (`components/InteractiveInfluencerGenerator.tsx`)

This component is used both on the landing page ("Generator Arena") and in **Dashboard → Models / Studio → Create a Post**, so both get video.

| Part | What it does |
|---|---|
| **📸 Image / 🎬 Video** switch | Replaces the old fake badge; sets `mediaType` state |
| **Video Length** (5s / 10s / 15s) | Only shown in video mode; longer takes more time |
| Aspect ratio | In video mode **1:1 is hidden** (the model only supports 9:16 and 16:9); if 1:1 was selected, it switches to 9:16 |
| Tip line | "Generate an image first, then switch to Video to animate it", or "✨ Your generated image will be animated" when a real image exists |
| Button | "Generate Influencer Video"; while generating, "Videos can take 1-3 minutes" |
| Progress bar | Moves slowly (1% every 1.5 s, stops at 92%) because videos take minutes, not seconds |
| Preview | `<video autoPlay loop muted playsInline controls>` with the image as `poster` |
| Download bar | "Format: MP4 · 10s · 9:16" + **Download Video ↓** |

### Key concepts to study

**1. Blob URLs: playing bytes in a `<video>` tag**

```tsx
const blob = await response.blob();               // MP4 bytes from our API
setGeneratedVideoUrl(URL.createObjectURL(blob));  // → "blob:http://localhost:3000/abc-123"
```

`URL.createObjectURL` gives an in-memory file a temporary URL that `<video src>` and `<a download>` can use. It holds memory until it's released, so the component frees the old one whenever it changes:

```tsx
useEffect(() => {
  return () => {                     // cleanup runs when the URL changes or the component unmounts
    if (generatedVideoUrl) URL.revokeObjectURL(generatedVideoUrl);
  };
}, [generatedVideoUrl]);
```

**2. Why `muted` + `playsInline`?** Browsers only allow **autoplay** for muted videos. `playsInline` stops iPhones from forcing fullscreen.

**3. Graceful fallback with `onError`.** If the video can't load (e.g. a stock clip returns 403), `onError` sets `videoLoadFailed`, and the still image is shown instead of a broken player.

**4. One response, two possible types.** The route answers with **either** video bytes **or** JSON. The browser checks the `Content-Type` header to know which:

```tsx
if (response.ok && contentType.startsWith("video/")) { /* play it */ }
else { const data = await response.json(); /* show the message */ }
```

**5. `useEffect` to keep state consistent.** Changing niche or style clears the old video, and entering video mode while 1:1 is selected switches to 9:16.

### Testing

| Test | Result |
|---|---|
| `POST /api/gemini/video` with the real key | **429** in 1.2 s: "no video-generation quota left…" (this also proves the `x-goog-api-key` header auth works) |
| Missing prompt | **400** "Prompt is required…" |
| Invalid key | **400** "API key not valid. Please pass a valid API key." |
| Browser, real request | Switch to Video, choose 10s, Generate → message after 1.1 s, still image shown, no console errors |
| Browser, **success path** (Google's answer replaced with a small test clip recorded by Playwright) | Video **plays** (`paused: false`), status shows **LIVE GEMINI API**, **Download Video** saves the file, no console errors |
| TypeScript (`npx tsc --noEmit`) | No errors |

⚠️ **Not yet tested:** a real video from Google, because the key has 0 quota. The request and response format comes from Google's Omni docs. Once billing is on, generate one 5-second video to confirm everything end-to-end.

### To get real videos

1. Enable **billing** for the key's project in Google AI Studio (aistudio.google.com).
2. Check the price of `gemini-omni-1.2-flash` on Google's pricing page first. Video is much more expensive than images.
3. Start with **5s** videos while testing.

### Ideas for next features (after an image/video is created)

1. **Save to Content Library**: add generated images/videos to `postsList`, so they appear under "Latest Generated Content" and the Content Library tab. Right now a generated post is lost when you leave the page.
2. **AI caption + hashtags**: generate a platform-specific caption (Instagram vs TikTok vs YouTube) with a Gemini text model, which is far cheaper than image/video.
3. **Schedule the post**: a "Schedule" button that sends the image/video plus caption to the Calendar tab with a date and time.
4. **Persist to Supabase**: upload files to Supabase Storage and save post rows in the database, so posts survive a page reload.
5. **Charge credits for video**: e.g. 50 for an image, 150 for a video, charged only when real media is generated.
6. **Image-to-video from saved models**: an "Animate" button on a model card in the Personas Directory.

---

## 14. Feature: Sample (dummy) data when the Gemini quota runs out

### The problem

The free Gemini API key allows only a few generations. After 4–5 images the quota runs out and Google answers with a **429 / RESOURCE_EXHAUSTED** error. Real images need a paid plan. Until then, the app should keep working instead of showing errors.

### What we want

1. **Gemini first.** Every image/video request still goes to Gemini.
2. **Sample data only when the quota is used up.** If Google says "quota exceeded", show a sample image/video with a clear message instead of an error.
3. **Other errors stay visible.** A wrong API key, for example, is still shown as an error, so real problems aren't hidden.

### How it works

```
Browser ──POST──▶ /api/gemini/generate
                    │
                    ├─ MOCK_GENERATION=true?  → sample image (Gemini skipped)       [optional dev switch]
                    ├─ no API key?            → sample image ("No key set")
                    └─ call Gemini
                         ├─ success           → real image ✅
                         ├─ quota used up     → sample image + "quota is used up" message
                         └─ other error       → error (e.g. "API key not valid")

/api/gemini/video works the same way; on quota errors the page plays its built-in sample clip.
```

The sample response has **the same shape** as a real one (`imageGeneration.output[0].url`), so the pages read it the same way. When you add billing, real images simply come back with no code change. Key idea: **fall back at the boundary and keep the contract the same.**

### Files

**New: `lib/mock-generation.ts`**

| Function / constant | What it does |
|---|---|
| `sampleImageResponse(prompt, message, extra)` | Builds a JSON response that looks like a real Gemini result, with a sample image. |
| `pickMockImage(prompt)` | Picks one of 12 Unsplash sample photos. It **hashes the prompt**, so the same prompt always gives the same image and different prompts give different ones. |
| `QUOTA_FALLBACK_IMAGE_MESSAGE` / `QUOTA_FALLBACK_VIDEO_MESSAGE` | "Your Gemini API quota is used up, so a sample … is shown." |
| `isMockMode()`, `mockDelay()`, `MOCK_*_MESSAGE` | For the optional `MOCK_GENERATION=true` switch (below). |

**Changed:**

- `app/api/gemini/generate/route.ts`: in the `catch` block, a quota error now returns `sampleImageResponse(...)` with `isFallback: true` (status 200) instead of a 429 error. `prompt` was moved outside the `try` so `catch` can use it.
- `app/api/gemini/video/route.ts`: a quota error now returns `{ isSimulated: true, isFallback: true, message }`.
- `app/dashboard/page.tsx`: checks **both** images for a sample. The quota can run out between the portrait and the full-body image, so one can be real and the other a sample.
- `components/InteractiveInfluencerGenerator.tsx`: shows the `message` from the server, so the user sees why a sample is shown.

### Response flags (what the page receives)

| Flag | Meaning |
|---|---|
| `isSimulated: true` | This is not a real Gemini result. (Already existed.) |
| `isFallback: true` | Gemini **was tried**, but the quota is used up. |
| `isMock: true` | Gemini was **skipped** because `MOCK_GENERATION=true`. |
| `message` | Text to show the user. |

### Optional: `MOCK_GENERATION` in `.env`

```env
MOCK_GENERATION=false   # normal: try Gemini first, samples only when quota is used up
MOCK_GENERATION=true    # always samples, Gemini never called (saves quota while building UI)
```

Keep it `false` normally. `true` is useful when you work on the UI and don't want to spend your few free generations.

### Key concepts to study

**1. Why the fallback is on the server.** All three pages (dashboard, studio, landing-page generator) call the same two API routes, so one change there covers all of them.

**2. Why only quota errors fall back.** If every error became a sample, a typo in the API key would look like "it works" and you'd never notice. `isQuotaError()` in `lib/gemini.ts` matches only quota/rate-limit messages.

**3. Status 200 instead of 429.** The sample *is* a valid answer for the page to show, so the route answers 200 and says what happened in `isFallback` and `message`.

### Testing (with the real key, quota already used up)

| Test | Result |
|---|---|
| `POST /api/gemini/generate` | Gemini called → quota error → sample image, `isFallback: true`, in **0.5 s** |
| `POST /api/gemini/video` | Gemini called → quota error → `isFallback: true` in **0.6 s** |
| Wrong API key | Still an **error**: "API key not valid" (not hidden) |
| `MOCK_GENERATION=true` (earlier test) | Sample image in 1.7 s, Gemini not called |
| Empty prompt | Still **400** "Prompt is required…" |
| `npx tsc --noEmit` | No errors |

⚠️ **Not tested yet:** the success path with a key that has quota left (ours is used up). When you have a working key, generate one image to confirm a real image appears.

### When you get a paid key

1. Put the key in `GEMINI_API_KEY` in `.env` (keep `MOCK_GENERATION=false`).
2. Generate one image and one 5s video. You should get real results; sample data only appears again if the quota runs out.

Note: credits are still deducted when a sample is shown (same as before). This could be changed to charge only for real generations.

---

## 15. Cleanup: fixing every lint, TypeScript and build warning

### Before

| Check | Result |
|---|---|
| `npx eslint .` | **64 problems** (30 errors, 34 warnings) |
| VS Code Problems panel | ~100 Tailwind "can be written as" warnings |
| `npm run build` | passed, but with 2 warnings (`middleware` deprecated, wrong workspace root) |

### After

| Check | Result |
|---|---|
| `npx eslint .` | **0 problems** |
| `npx tsc --noEmit` | **0 errors** |
| `npm run build` | **0 warnings**, all 9 routes built |
| Browser test (Playwright, 11 checks) | all pass, **0 console errors** |

### What was fixed, and why

#### 1. `setState` inside `useEffect` (React rule `react-hooks/set-state-in-effect`)

**The problem:** code like this runs an extra render every time:

```tsx
// ❌ Before: render → effect runs → setUserPrompt → render again
useEffect(() => {
  setUserPrompt(buildPrompt(niche, style, platform));
}, [niche, style, platform]);
```

**The rule of thumb:** an effect is for talking to things *outside* React (localStorage, Supabase, timers). If you're just copying or calculating from other state, there are better ways:

| Situation | Fix | Where |
|---|---|---|
| Value is **calculated** from other state | A plain `const` (no state at all) | `dynamicPrompt` in `InfluencerStudio.tsx`; `videoLoadFailed = failedVideoSrc === videoSrc` in the generator |
| Value must change **when the user clicks** something | Update it **in the click handler** | `changeSelection()` and `changeMediaType()` in `InteractiveInfluencerGenerator.tsx` |
| Value comes from the **URL** at start | Lazy initial state: `useState(() => ...)` | OAuth error in `app/auth/signin/page.tsx` |
| Value comes from **localStorage / Supabase / auth** | Keep the effect, with a comment explaining why | 4 places, marked `eslint-disable-next-line` + reason |

Example from the generator:

```tsx
// ✅ After: one function updates everything when a niche/style/platform button is clicked
const changeSelection = (next: { niche?: Niche; style?: Style; platform?: Platform }) => {
  const n = next.niche ?? niche; /* ... */
  setNiche(n); setStyle(s); setPlatform(p);
  setUserPrompt(buildDefaultPrompt(n, s, p));
  if (next.niche || next.style) { setProfile(INFLUENCER_DB[n][s]); setGeneratedVideoUrl(null); }
};
```

Why localStorage still needs an effect: the page is first rendered **on the server**, where `localStorage` doesn't exist. Reading it during render would make the server HTML and browser HTML differ (a "hydration mismatch"). So it must be read after the first render, which is exactly what an effect does.

#### 2. "Cannot access variable before it is declared" (`react-hooks/immutability`)

`useEffect(() => { fetchProfile(); }, ...)` appeared **above** `const fetchProfile = ...`. It worked at runtime (effects run after render), but it's confusing and the effect's dependency list was missing `fetchProfile`.

**Fix** (dashboard and studio): move the function above the effect and wrap it in `useCallback`:

```tsx
const fetchProfile = useCallback(async () => { /* ... */ }, [user]); // new function only when `user` changes
useEffect(() => { /* ... */ fetchProfile(); }, [user, authLoading, router, fetchProfile]);
```

`useCallback` keeps the same function between renders, so listing it as a dependency doesn't re-run the effect on every render.

#### 3. `any` types (`@typescript-eslint/no-explicit-any`)

`any` turns off TypeScript's checking. Replaced with real types:

- `catch (err: any)` → `catch (err)` + `const error = err instanceof Error ? err : new Error(String(err))`. In JavaScript **anything** can be thrown (a string, a number…), so we check before reading `.message`.
- Dashboard: new `InfluencerModel` and `GeneratedPost` interfaces for `modelsList` / `postsList`.
- Studio: new `DbPostRow` interface for the Supabase posts + models join.
- `lib/gemini-video.ts`: new `InteractionStep` interface for Google's response.
- Sign-in: `(signUpError as any).status` → `signUpError.status` (Supabase's `AuthError` already has `status`).

#### 4. Small ones

- Removed unused imports (`Sparkles`, `Zap`, `Check`, `Settings`) and unused `catch (e)` variables (`catch {` is allowed when you don't use the error).
- Removed `getGeminiGenerationStatus()` from `lib/gemini.ts` (never called).
- `postsList` had an unused setter → `const [postsList] = useState(...)`.
- `<a href="/">` → `<Link href="/">` on the sign-in page (client-side navigation, no full reload).
- `model's` in JSX → `model&apos;s`.

#### 5. `<img>` warnings → rule turned off (on purpose)

ESLint suggests Next.js `<Image>`. But our images are mostly **base64 data URLs from Gemini**, **blob: URLs** and remote avatars, which `<Image>` can't optimize anyway, and it needs fixed sizes or extra config. So `@next/next/no-img-element` is switched off in `eslint.config.mjs`, with a comment explaining why.

`.github/modernize/**` (files from an editor extension, not part of the app) is also ignored by ESLint.

#### 6. Tailwind v4 class names (105 changes in 12 files)

Tailwind v4 renamed some classes. The old ones still work, but the editor warns. Changed with a script:

| Old | New | Why |
|---|---|---|
| `bg-gradient-to-r` | `bg-linear-to-r` | v4 name (there are now also radial/conic gradients) |
| `w-[500px]` | `w-125` | v4 accepts any number: 1 unit = 4px, so 500px = 125 |
| `w-[250px]` | `w-62.5` | half-steps work too |
| `aspect-[4/5]` | `aspect-4/5` | no brackets needed |
| `flex-shrink-0` | `shrink-0` | shorter v4 name |

Verified: every new class name is in the built CSS file, and the screenshot looks the same.

#### 7. Build warnings

- **`middleware.ts` → `proxy.ts`**: Next.js 16 renamed this file convention (see `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`). Renamed the file and the function `middleware` → `proxy`. Same behaviour: it refreshes the Supabase session before every request. Tested: `/dashboard` still redirects to sign-in when logged out.
- **Wrong workspace root**: there's an extra `package-lock.json` in `C:\Users\Umesh Gupta\` (your home folder), so Next.js guessed the wrong project root. Fixed by setting `turbopack.root` in `next.config.ts`. (You can also delete that stray file if you don't use it.)

### Browser test (Playwright, production build)

| Check | Result |
|---|---|
| Default prompt filled on load | PASS |
| Clicking niche / style / platform updates the prompt | PASS |
| You can still type your own prompt | PASS |
| 1:1 selected → switch to Video → becomes 9:16, 1:1 hidden | PASS |
| Generate video → "quota is used up" sample notice | PASS |
| Generate image → "quota is used up" sample notice | PASS |
| Sign-in shows OAuth error only when `?error=auth_callback_error` is in the URL | PASS |
| Console errors | none |

### Commands to check the project yourself

```bash
npx eslint .        # code quality: should print nothing
npx tsc --noEmit    # TypeScript: should print nothing
npm run build       # production build: should end with the route list, no ⚠
```

---

## 16. Bug: "components.ComponentMod.handler is not a function" (stale .next cache)

### Symptom

Every page showed:

```
Runtime TypeError
components.ComponentMod.handler is not a function
Next.js version: 16.2.9 (Turbopack)
```

The dev server log had the same error, and all pages returned **500**.

### Cause

Nothing was wrong in the code. The **`.next` folder** (Next.js's compiled-code cache) was out of date:

1. `npm run build` (production build) had been run **while `npm run dev` was running**. Both write into `.next`, so dev and production files got mixed.
2. `middleware.ts` had been renamed to `proxy.ts`, but the running dev server still had the old compiled middleware in memory and cache.

The dev server then loaded a compiled module that didn't match what it expected, so `handler` was missing.

### Fix

```powershell
# 1. Stop the dev server (Ctrl+C in its terminal)
# 2. Delete the cache. It's safe: Next.js rebuilds it.
Remove-Item -Recurse -Force .next
# 3. Start again
npm run dev
```

After this, `/` and `/auth/signin` returned **200**, `/dashboard` redirected (307) as expected, and the API worked.

### Lesson

> When Next.js shows a strange error that doesn't point to your code (especially after renaming files, changing `next.config.ts`, or running `npm run build`), **stop the server, delete `.next`, and restart.** That's the first thing to try.

Also: don't run `npm run build` while `npm run dev` is running in the same folder.

### Separate issue found: Supabase project can't be reached

The fresh dev log showed `TypeError: fetch failed` from `supabase.auth.getUser()` in `lib/supabase/middleware.ts`. Checking it:

| Test | Result |
|---|---|
| `https://www.google.com` | 200 (internet works) |
| `https://supabase.com` | 200 |
| Your project URL (`<project>.supabase.co`) | **Could not resolve host** |
| A made-up project URL | Could not resolve host (same) |

So the project's address doesn't exist right now. Most likely the **free Supabase project was paused** (Supabase pauses free projects after about a week without activity).

**To fix:** open the Supabase dashboard (supabase.com/dashboard) → your project → **Restore project**, then wait a few minutes. If the project was deleted, create a new one and put its URL and keys in `.env`.

Until then the app still works: sign-in falls back to **Instant Demo Access**, and profiles/models use localStorage. The `fetch failed` lines in the log are just noise from that.

#### The same problem in the browser: "Console TypeError: Failed to fetch"

The browser can show this Next.js dev overlay:

```
Console TypeError: Failed to fetch
  at SupabaseAuthClient._refreshAccessToken ...
  at SupabaseAuthClient._recoverAndRefresh ...
  at SupabaseAuthClient._initialize ...
```

**Why:** you signed in earlier, so the browser still has a saved Supabase session (an `sb-...-auth-token` cookie). When the page loads, the Supabase client sees the token has expired and tries to **refresh** it with the Supabase server. The server can't be reached (project paused), so `fetch` fails. Supabase catches this error itself and logs it with `console.error` (`node_modules/@supabase/auth-js/dist/module/GoTrueClient.js`, `_recoverAndRefresh`). The Next.js dev overlay shows every `console.error`, even ones that are handled.

So the app isn't broken: the library just reports that it couldn't refresh the login. In production nobody sees the overlay; it's only a console message.

**Fixes:**
1. **Real fix:** restore the Supabase project (see above). The refresh then succeeds and the error disappears.
2. **Quick fix for now:** clear the old login in the browser: DevTools (F12) → Application → Storage → **Clear site data** for `localhost:3000`. With no saved session, Supabase doesn't try to refresh, so there's no error. Then use **Instant Demo Access**.
