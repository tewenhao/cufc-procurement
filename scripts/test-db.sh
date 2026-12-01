#!/usr/bin/env bash
# Applies the migrations to a throwaway local Postgres database and runs the
# workflow tests. Needs a local Postgres you can reach with psql, e.g.
#   PGHOST=localhost PGPORT=5432 PGUSER=postgres ./scripts/test-db.sh
# The stubs imitate the bits of Supabase the migrations rely on (auth.uid(),
# roles, storage tables). Every "blocked as expected" line is a passing check.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=cufc_procurement_test
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -v ON_ERROR_STOP=1 -q -d $DB -f supabase/tests/00_supabase_stubs.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -d $DB -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -d $DB -f supabase/tests/10_workflow.sql
echo "All database checks ran."
