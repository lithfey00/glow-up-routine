/*
# Install pg_net for testing edge functions from SQL

This is a utility migration to enable HTTP calls from the database,
so we can test the glow-ai edge function from SQL.
*/

CREATE EXTENSION IF NOT EXISTS pg_net;
