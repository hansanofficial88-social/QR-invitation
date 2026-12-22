-- M6: kunci search_path dua fungsi bantu (temuan Security Advisor Supabase,
-- lint 0011 function_search_path_mutable). Isi fungsi tidak berubah.
alter function normalize_code(text) set search_path = pg_catalog;
alter function set_updated_at() set search_path = pg_catalog;
