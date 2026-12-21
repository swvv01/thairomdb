# Social Sharing & Open Graph Preview Gotchas

The frontend uses Angular `withHashLocation()` (`/#/game/:gameid`) hosted on Cloudflare Pages (`https://thairomdb.pages.dev/`). `firebase.json` redirects `thairomdb.web.app` to `thairomdb.pages.dev`.

## Why Client-Side `Title` / `Meta` Is Not Enough

- Updating `Title` (e.g., `GameDetailPageComponent`) updates the browser tab title only. Social scrapers (`facebookexternalhit`, LINE, Discord) do not read `#hash` fragments or run Angular client-side JS.
- Currently, the Share button in `PatchCardListComponent` intentionally stays on `/#/translator?translator=...&game=...`, and `r2-worker` does **not** expose a `/share/game/:gameid` endpoint.

## Redirect Gotchas Found in Live Facebook Testing

If building an Edge/Worker OG preview HTML endpoint again (e.g., on `r2-worker` or Cloudflare Pages Functions):

- Do **not** use HTTP `302` redirects or `<meta http-equiv="refresh" content="0;url=...">`: Facebook follows them to `https://thairomdb.pages.dev/`, strips the `#hash`, and replaces the game preview with the default homepage OG tags.
- Do **not** include an unguarded `<script>window.location.replace("https://thairomdb.pages.dev/...")</script>` in HTML served to Facebook: even when **Facebook Sharing Debugger** displays the game title and cover correctly, **Facebook Create Post composer** can still follow the JS redirect and show `THAIROMDB.PAGES.DEV` + the default logo/title (even for brand-new game IDs).
- If auto-redirecting human visitors is required, separate bot vs. browser responses strictly by `User-Agent` (with separate `caches.default` cache keys so Edge caching never mixes bot and browser HTML), or omit auto-redirect entirely.

## R2 Cache & Cloudflare Free-Tier Notes

- `PatchRepository.watchAll()` loads the game list from R2 `cache/patches.json`. Users do not see newly added games until the admin refreshes the R2 cache, so long Edge cache TTLs (e.g., 30 days for found games, 1 hour for fallback) are safe for new games.
- Cloudflare **Workers Free** hard-caps at 100,000 requests/day without auto-charging. **R2** can bill overages if a payment method is attached and Class B reads exceed 10M/month, so always pair any R2-backed public preview endpoint with `caches.default` + `Cache-Control`.
