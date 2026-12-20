// Shared test helper: a real Postgres (PGlite) set up like Supabase, with the FITSMEN migrations applied.
import { readFileSync } from 'fs';
import { PGlite } from '@electric-sql/pglite';

export async function makeDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    -- Supabase defaults: every new table and function in public is granted to the API roles.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  await db.exec(readFileSync('supabase/migrations/0001_profiles.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0002_social.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0003_leaderboard.sql', 'utf8'));
  return db;
}
