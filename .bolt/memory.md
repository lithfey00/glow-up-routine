# Project memory

## Product intent & audience

- **Glow Up Routine**: mobile-first self-care / glow-up companion app.
- Core topics: self-care routines, skincare & beauty, daily motivation, healthy habits, glow-up plans, goals & progress tracking.
- Bilingual audience: Dutch and English speakers; AI replies match user's language.
- New feature: **Glow AI** — personal AI chat assistant ("Your personal glow-up companion").

## Brand personality & voice

- Friendly, motivating, personal, warm.
- "Glow" branding throughout; encouraging tone with welcoming messages.
- Non-clinical: explicitly avoids medical diagnoses; includes privacy disclaimer.

## Visual design & UX direction

- Pink/purple Glow Up theme (existing palette preserved across new feature).
- Floating animated chat button (bottom-right) with soft pulsing glow.
- Full-screen chat interface: welcome message, suggested starter questions, typing animation, loading states, clear error messages, disclaimer under input.
- Mobile-first; fully responsive.
- Lucide React icons only; Tailwind CSS for styling.
- Haptic feedback integrated (including `error` pattern).

## Decisions, constraints & rationale

- **Stack**: React + TypeScript + Vite + Tailwind + Supabase + Lucide React. No extra UI/icon packages.
- **Auth model**: no-auth, single-tenant; localStorage `sessionId` (text) used as `user_id` across all Supabase tables. RLS policies `TO anon, authenticated`.
- **AI architecture**: OpenAI API called via Supabase Edge Function (`supabase/functions/glow-ai/index.ts`); API key stored only as server-side Supabase secret (`OPENAI_API_KEY`), never in frontend.
- **Chat persistence**: new table `glow_ai_messages` scoped by session `user_id`; history persists across sessions.
- **Personalization context**: AI receives user level, streak, glow points, today's progress, and onboarding preferences.
- **Non-destructive**: new feature built additively; existing design, colors, functionality, and database untouched.
- **Files added**: migration for `glow_ai_messages`, edge function, `supabase/config.toml`, `src/mobile/components/GlowAI.tsx`.
- **Files edited**: `src/mobile/MobileApp.tsx` (mount Glow AI button).

## Open questions & assumptions

- `OPENAI_API_KEY` Supabase secret not yet set by user; feature shows "not configured" message until added.
- Consent for personal-data use in AI context assumed handled by existing app setup — may need explicit consent UI.
- No model selection or token-cost controls specified yet.