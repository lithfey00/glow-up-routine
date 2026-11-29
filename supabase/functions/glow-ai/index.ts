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

interface RequestBody {
  messages: ChatMessage[];
  user_id: string;
  context?: {
    focus?: string;
    timeBudget?: number;
    level?: number;
    streak?: number;
    glowPoints?: number;
    totalCompleted?: number;
    todayCompleted?: number;
    buddyStage?: string;
  };
  language?: "nl" | "en";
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
    const { messages, user_id, context, language } = body;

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

    // Build the system prompt with optional personalization context.
    let systemContent = SYSTEM_PROMPT;
    if (context) {
      const ctxParts: string[] = [];
      if (context.focus) ctxParts.push(`Primary focus: ${context.focus}`);
      if (context.timeBudget) ctxParts.push(`Daily time budget: ${context.timeBudget} minutes`);
      if (context.level) ctxParts.push(`Current level: ${context.level}`);
      if (context.streak !== undefined) ctxParts.push(`Current streak: ${context.streak} days`);
      if (context.glowPoints !== undefined) ctxParts.push(`Glow points: ${context.glowPoints}`);
      if (context.totalCompleted !== undefined) ctxParts.push(`Total challenges completed: ${context.totalCompleted}`);
      if (context.todayCompleted !== undefined) ctxParts.push(`Completed today: ${context.todayCompleted}`);
      if (context.buddyStage) ctxParts.push(`Buddy evolution stage: ${context.buddyStage}`);
      if (language) ctxParts.push(`Preferred language: ${language === "nl" ? "Dutch" : "English"}`);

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

    const openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: payloadMessages,
        max_tokens: 600,
        temperature: 0.7,
      }),
    });

    if (!openaiResponse.ok) {
      const errText = await openaiResponse.text().catch(() => "");
      console.error("OpenAI error:", openaiResponse.status, errText);
      return new Response(
        JSON.stringify({ error: "Glow AI couldn't respond right now. Please try again in a moment." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const openaiData = await openaiResponse.json();
    const reply: string | undefined = openaiData?.choices?.[0]?.message?.content;

    if (!reply || typeof reply !== "string") {
      return new Response(
        JSON.stringify({ error: "Glow AI returned an empty response. Try rephrasing your message." }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Persist the user message and assistant reply to the database.
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (supabaseUrl && serviceRoleKey) {
      const supabase = createClient(supabaseUrl, serviceRoleKey);
      const lastUserMsg = [...recent].reverse().find((m) => m.role === "user");
      const rowsToInsert = [];
      if (lastUserMsg) {
        rowsToInsert.push({ user_id, role: "user", content: lastUserMsg.content });
      }
      rowsToInsert.push({ user_id, role: "assistant", content: reply });
      // Best-effort insert; failures don't block the response.
      supabase.from("glow_ai_messages").insert(rowsToInsert).then(
        (res) => {
          if (res.error) console.error("Failed to save chat history:", res.error.message);
        },
      );
    }

    return new Response(
      JSON.stringify({ reply }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("glow-ai error:", err);
    return new Response(
      JSON.stringify({ error: "Something went wrong. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
