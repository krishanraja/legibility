Status: A page-reading key (Firecrawl) and a web-search key (Parallel) were added on 2026-11-20 to the edge function secrets of the Supabase project this repository runs on. Checked by name only, no value read. Nothing uses them yet and no spend has happened.
Changed: docs only. They are readable from that project's edge functions, not from GitHub Actions, a Vercel function or Python unless mirrored, which is a secret write needing Krish's approval. A page-reading fallback belongs in the separate worker, compared against its own extractor on a sample first; the 100 percent coverage rule holds under src/lib/api.
Next: none until the worker's weak pages are listed.
North Star check (2026-11-20): holds, no movement.
