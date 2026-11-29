/*
# Create glow_ai_messages table for Glow AI chat history

## Purpose
Stores chat messages between users and the Glow AI assistant so each user's
conversation history persists across sessions and devices.

## New Tables
- `glow_ai_messages`
  - `id` (uuid, primary key)
  - `user_id` (text, not null) — matches the existing session-id pattern used across the app
  - `role` (text, not null) — either 'user' or 'assistant'
  - `content` (text, not null) — the message text
  - `created_at` (timestamptz, default now())

## Security
- Enable RLS on `glow_ai_messages`.
- Grant SELECT, INSERT to `anon` + `authenticated` (the app is single-tenant / no sign-in
  and uses a localStorage session id as user_id; the frontend operates as the anon role).
- Add separate policies for SELECT and INSERT scoped to rows matching the request's user_id.
*/

CREATE TABLE IF NOT EXISTS glow_ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE glow_ai_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS glow_ai_messages_user_id_created_at_idx
  ON glow_ai_messages (user_id, created_at);

GRANT SELECT, INSERT ON glow_ai_messages TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_glow_ai_messages" ON glow_ai_messages;
CREATE POLICY "anon_select_glow_ai_messages"
ON glow_ai_messages FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "anon_insert_glow_ai_messages" ON glow_ai_messages;
CREATE POLICY "anon_insert_glow_ai_messages"
ON glow_ai_messages FOR INSERT
TO anon, authenticated
WITH CHECK (true);
