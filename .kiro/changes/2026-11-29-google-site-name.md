# Changes: Google site name

Google showed "pursio.fun" as the site name above the landing result. Google takes the site name from `WebSite` structured data and `og:site_name`; the landing had neither, so it fell back to the domain.

- **Repos and branches:** `pursio` (current branch)
- **State:** uncommitted
- **Size:** 2 files changed, 1 added, in 1 group

## Review order

1. G1: the only group.

## Groups

### G1. Tell Google the site name

Adds a `WebSite` JSON-LD block (name "Pursio", url `https://pursio.fun/`) and `og:site_name` to the landing head.

| File | Why it changed |
|---|---|
| [app/pages/index.vue:35](../../app/pages/index.vue#L35) | Adds the JSON-LD script and `ogSiteName` next to the existing title, canonical and Open Graph tags |
| [CHANGELOG.md](../../CHANGELOG.md) | Fixed entry under Unreleased |

- **Related, not changed:** [app/utils/landing-copy.ts](../../app/utils/landing-copy.ts) (`LANDING_COPY.brandName` is the name used), [app/utils/landing.ts](../../app/utils/landing.ts) (`SITE_URL`)
- **Watch for:** Google only updates the site name after it recrawls the home page; the change is not visible in search right away.

## Not changed on purpose

- The other SEO gaps found in the same review (missing `public/og.png`, `robots.txt`, sitemap, `noindex` on app pages, Twitter card tags) are left for a separate change.

## Verification

- **Run:** `yarn typecheck` passed; `yarn build` passed; `yarn dev` + `curl /` shows `<title>Pursio · Type a hobby. Get a path.</title>`, the `application/ld+json` WebSite block and `<meta property="og:site_name" content="Pursio">` in the server-rendered HTML.
- **Not run:** Google Rich Results Test against production (needs a deploy).

## Manual checks before release

- [ ] After deploy, run https://search.google.com/test/rich-results on https://pursio.fun/ and confirm the WebSite item is detected.
- [ ] In Search Console, request indexing of https://pursio.fun/.
