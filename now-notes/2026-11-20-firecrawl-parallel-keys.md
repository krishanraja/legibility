Status: A page-reading key (Firecrawl) and a web-search key (Parallel) were added on 2026-11-20 to the edge function secrets of the Supabase project this repository runs on; checked by name only, no value read, nothing uses them and no spend has happened. They are readable only from that project's edge functions, not from GitHub Actions, Vercel or Python unless mirrored (a secret write that needs Krish's approval).
Changed: Nothing in this repository; the extraction lives in the separate worker, so any page-reading fallback belongs there, compared against the worker's own extractor on a sample first, keeping the 100 percent coverage rule for anything added under src/lib/api.
Next: none until the worker's weak pages are listed.
North Star check (2026-11-20): holds, no movement.
