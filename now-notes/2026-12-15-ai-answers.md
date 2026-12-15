# 2026-12-15: Markdown copies and AI crawler counts

Status: Built on branch claude/gallant-heisenberg-dki52y, not yet deployed. Every answer and every /why page now has a Markdown copy at its URL plus `.md` (and `/answers.md`, `/why.md` for the hubs), served as text/markdown with a canonical Link header, linked from its page with rel="alternate", listed in llms.txt and llms-full.txt beside the page, and kept out of the sitemap. A test renders each real page and fails if its copy carries a word the page does not show, or in a different order. src/server.ts now reports AI crawler visits (host, path and bot slug only) to Control Center, fire-and-forget, and does nothing until AEO_CRAWLER_TOKEN is set in Vercel.

Next: after merge, the coordinator sets AEO_CRAWLER_TOKEN on the Vercel project and confirms one crawler visit lands at the ingest.

North Star check (2026-12-15): holds. This makes the answers agent builders ask easier for assistants to read and cite, which is how a developer finds the API; it does not move this week's production-agent count directly.
