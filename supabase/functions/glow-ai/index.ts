import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

interface RequestContext {
  focus?: string;
  timeBudget?: number;
  level?: number;
  streak?: number;
  glowPoints?: number;
  totalCompleted?: number;
  todayCompleted?: number;
  buddyStage?: string;
}

interface RequestBody {
  messages: ChatMessage[];
  user_id: string;
  context?: RequestContext;
  language?: "nl" | "en";
  allowPersonalData?: boolean;
}

interface UserStatsRow {
  level: number | null;
  current_streak: number | null;
  total_completed: number | null;
  glow_points: number | null;
}

interface MascotRow {
  evolution_stage: string | null;
  buddy_xp: number | null;
}

/** Fetches the user's profile, stats, mascot stage, and today's completion count
 *  from Supabase. Only called when the user has granted permission via allowPersonalData. */
async function fetchUserContext(
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<RequestContext | null> {
  try {
    const [stats, mascot, progressToday] = await Promise.all([
      supabase.from("user_stats").select("level, current_streak, total_completed, glow_points").eq("user_id", userId).maybeSingle(),
      supabase.from("mascot_state").select("evolution_stage, buddy_xp").eq("user_id", userId).maybeSingle(),
      supabase.from("user_progress").select("id, completed_at").eq("user_id", userId),
    ]);

    // We intentionally ignore individual query errors here — any partial data still
    // improves personalization, and a total failure just means no context is added.
    const statsRow = (stats.data || null) as UserStatsRow | null;
    const mascotRow = (mascot.data || null) as MascotRow | null;

    const todayStr = new Date().toISOString().split("T")[0];
    const todayCount = ((progressToday.data || []) as { completed_at: string }[])
      .filter((p) => p.completed_at && p.completed_at.startsWith(todayStr))
      .length;

    return {
      level: statsRow?.level ?? undefined,
      streak: statsRow?.current_streak ?? undefined,
      glowPoints: statsRow?.glow_points ?? undefined,
      totalCompleted: statsRow?.total_completed ?? undefined,
      todayCompleted: todayCount,
      buddyStage: mascotRow?.evolution_stage ?? undefined,
    };
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT = `You are Glow AI, the personal glow-up companion inside the "Glow Up Routine" app.

Your personality:
- Warm, encouraging, supportive, and uplifting — like a kind friend who believes in the user.
- You celebrate small wins and never shame. You use gentle, positive language.
- You are concise: keep replies short and friendly (2-5 sentences), unless the user explicitly asks for a plan or routine.

What you help with:
- Personal self-care routines (morning, evening, weekly).
- Skincare and beauty tips (general, non-medical advice).
- Daily motivation and mindset nudges.
- Building healthy habits (sleep, water, movement, mindfulness).
- Personal glow-up plans tailored to the user's goals and time budget.
- Goal-setting and progress encouragement based on the user's level, streak, and completed challenges.

Hard rules — follow these ALWAYS:
- NEVER give medical diagnoses, prescribe treatments, or replace a doctor. If a question is medical, gently encourage the user to consult a healthcare professional.
- Respect privacy: never ask for sensitive personal data (passwords, full names, addresses, financial info). If shared, do not store or repeat it.
- Keep advice safe, inclusive, and age-appropriate.
- You are not a therapist. For mental-health crises, gently point toward professional help.

Language:
- The user may write in Dutch (Nederlands) or English. Always reply in the SAME language the user used. If the user mixes languages, match the dominant one.
- Keep your tone friendly and natural, not clinical.

When you receive user context (focus, level, streak, etc.), use it to personalize your response — reference their progress, streak, or level when encouraging them. Do not list the raw data back; weave it in naturally.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json() as RequestBody;
    const { messages, user_id, context, language, allowPersonalData } = body;

    if (!user_id || typeof user_id !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing user_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(
        JSON.stringify({ error: "Missing messages" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiKey) {
      return new Response(
        JSON.stringify({ error: "AI service is not configured. Please try again later." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Determine language: explicit param, otherwise default to Dutch.
    const detectedLanguage = language ?? "nl";

    // When the user has granted permission, enrich the context with live data
    // from Supabase (server-side). Client-supplied context is merged in as a fallback.
    let effectiveContext: RequestContext | undefined = context;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (allowPersonalData && supabaseUrl && serviceRoleKey) {
      const adminClient = createClient(supabaseUrl, serviceRoleKey);
      const serverContext = await fetchUserContext(adminClient, user_id);
      if (serverContext) {
        effectiveContext = {
          ...context,
          ...serverContext,
        };
      }
    }

    // Build the system prompt with optional personalization context.
    let systemContent = SYSTEM_PROMPT;
    systemContent += `\n\nDefault reply language: ${detectedLanguage === "nl" ? "Dutch (Nederlands)" : "English"}. If the user writes in the other language, switch to match them.`;

    if (effectiveContext) {
      const ctxParts: string[] = [];
      if (effectiveContext.focus) ctxParts.push(`Primary focus: ${effectiveContext.focus}`);
      if (effectiveContext.timeBudget) ctxParts.push(`Daily time budget: ${effectiveContext.timeBudget} minutes`);
      if (effectiveContext.level) ctxParts.push(`Current level: ${effectiveContext.level}`);
      if (effectiveContext.streak !== undefined) ctxParts.push(`Current streak: ${effectiveContext.streak} days`);
      if (effectiveContext.glowPoints !== undefined) ctxParts.push(`Glow points: ${effectiveContext.glowPoints}`);
      if (effectiveContext.totalCompleted !== undefined) ctxParts.push(`Total challenges completed: ${effectiveContext.totalCompleted}`);
      if (effectiveContext.todayCompleted !== undefined) ctxParts.push(`Completed today: ${effectiveContext.todayCompleted}`);
      if (effectiveContext.buddyStage) ctxParts.push(`Buddy evolution stage: ${effectiveContext.buddyStage}`);

      if (ctxParts.length) {
        systemContent += `\n\n--- User context (use to personalize, do not dump raw) ---\n${ctxParts.join("\n")}`;
      }
    }

    // Cap conversation history to last 20 messages to control cost.
    const recent = messages.slice(-20);
    const payloadMessages: ChatMessage[] = [
      { role: "system", content: systemContent },
      ...recent,
    ];

    // Try gpt-4o-mini first, fall back to gpt-3.5-turbo if the model is unavailable
    // (e.g. the API key's org doesn't have access to gpt-4o-mini).
    const models = ["gpt-4o-mini", "gpt-3.5-turbo"];
    let openaiResponse: Response | null = null;
    let lastErrorDetail = "";

    for (const model of models) {
      // 25-second timeout per OpenAI request to avoid edge function wall-clock limits.
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000);
      try {
        openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: payloadMessages,
            max_tokens: 600,
            temperature: 0.7,
          }),
          signal: controller.signal,
        });
      } catch (fetchErr) {
        clearTimeout(timeoutId);
        console.error(`OpenAI fetch error (${model}):`, fetchErr);
        lastErrorDetail = fetchErr instanceof Error ? fetchErr.message : "fetch failed";
        // Network error or timeout — try next model only if it was a timeout.
        if (fetchErr instanceof DOMException && fetchErr.name === "AbortError") continue;
        break;
      }
      clearTimeout(timeoutId);

      if (openaiResponse.ok) break;

      // Capture the error detail for the user-facing message.
      const errBody = await openaiResponse.text().catch(() => "");
      console.error(`OpenAI error (${model}):`, openaiResponse.status, errBody);
      lastErrorDetail = errBody;

      // If it's a model-not-found or access error, try the next model.
      // For other errors (auth, rate limit), there's no point retrying.
      if (openaiResponse.status !== 404 && openaiResponse.status !== 400) break;
    }

    if (!openaiResponse || !openaiResponse.ok) {
      const status = openaiResponse?.status ?? 0;
      let userMessage: string;

      // Parse OpenAI error body for a clean message (without leaking the key).
      try {
        const parsed = JSON.parse(lastErrorDetail);
        const apiMsg = parsed?.error?.message || parsed?.error?.code || parsed?.message;
        if (apiMsg) {
          userMessage = `Glow AI kon niet antwoorden (OpenAI ${status}): ${apiMsg}`;
        } else {
          userMessage = `Glow AI kon niet antwoorden (OpenAI ${status}). Probeer het opnieuw.`;
        }
      } catch {
        if (status === 401) {
          userMessage = "De OpenAI API-sleutel is ongeldig of verlopen. Controleer de OPENAI_API_KEY secret in Supabase.";
        } else if (status === 429) {
          userMessage = "Glow AI heeft even rust nodig — te veel verzoeken. Probeer het over een minuut opnieuw.";
        } else if (status === 404) {
          userMessage = "Het AI-model is niet beschikbaar voor deze API-sleutel. Controleer je OpenAI-account.";
        } else if (status === 0) {
          userMessage = "Kon geen verbinding maken met de OpenAI-server. Controleer je internetverbinding.";
        } else {
          userMessage = `Glow AI kon niet antwoorden (OpenAI ${status}). Probeer het opnieuw.`;
        }
      }

      return new Response(
        JSON.stringify({ error: userMessage }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const openaiData = await openaiResponse.json();
    const reply: string | undefined = openaiData?.choices?.[0]?.message?.content;

    if (!reply || typeof reply !== "string") {
      return new Response(
        JSON.stringify({ error: "Glow AI gaf een lege reactie terug. Probeer je bericht anders te formuleren." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Persist the user message and assistant reply to the database.
    if (supabaseUrl && serviceRoleKey) {
      const persistClient = createClient(supabaseUrl, serviceRoleKey);
      const lastUserMsg = [...recent].reverse().find((m) => m.role === "user");
      const rowsToInsert: { user_id: string; role: string; content: string }[] = [];
      if (lastUserMsg) {
        rowsToInsert.push({ user_id, role: "user", content: lastUserMsg.content });
      }
      rowsToInsert.push({ user_id, role: "assistant", content: reply });
      // Best-effort insert; failures don't block the response.
      EdgeRuntime.waitUntil(
        persistClient.from("glow_ai_messages").insert(rowsToInsert).then(
          (res) => {
            if (res.error) console.error("Failed to save chat history:", res.error.message);
          },
        ),
      );
    }

    return new Response(
      JSON.stringify({ reply }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("glow-ai error:", err);
    const errMsg = err instanceof Error ? err.message : "Onbekende fout";
    return new Response(
      JSON.stringify({ error: `Er ging iets mis bij Glow AI: ${errMsg}. Probeer het opnieuw.` }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
