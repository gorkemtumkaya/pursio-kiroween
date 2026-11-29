# Changes: SEO fixes (Google site name, crawl rules, page meta)

Google showed "pursio.fun" as the site name above the landing result, and an SEO review found more gaps: no robots.txt or sitemap, private app pages open to indexing, no Twitter card, and no description or canonical on the public pages other than the landing.

- **Repos and branches:** `pursio` (current branch)
- **State:** uncommitted
- **Size:** 6 files changed, 3 added, in 4 groups

## Review order

1. G1: site name, the reported problem.
2. G2: crawl rules; the `noindex` list is the part that needs judgement.
3. G3 and G4: meta tags, mechanical.

## Groups

### G1. Tell Google the site name

Google takes the site name from `WebSite` structured data and `og:site_name`; the landing had neither, so it fell back to the domain.

| File | Why it changed |
|---|---|
| [app/pages/index.vue:35](../../app/pages/index.vue#L35) | Adds a `WebSite` JSON-LD block (name "Pursio", url `https://pursio.fun/`) and `ogSiteName` |

- **Related, not changed:** [app/utils/landing-copy.ts](../../app/utils/landing-copy.ts) (`LANDING_COPY.brandName`), [app/utils/landing.ts](../../app/utils/landing.ts) (`SITE_URL`)
- **Watch for:** Google only updates the site name after it recrawls the home page.

### G2. Crawl rules: robots.txt, sitemap, noindex on app pages

| File | Why it changed |
|---|---|
| [public/robots.txt](../../public/robots.txt) | New. Allows everything except `/api/`, and points to the sitemap |
| [public/sitemap.xml](../../public/sitemap.xml) | New. Lists the public pages: `/`, `/pricing`, `/privacy`, `/terms`, `/refund` |
| [nuxt.config.ts](../../nuxt.config.ts) | `routeRules` sends `X-Robots-Tag: noindex` on `/new`, `/path`, `/quests`, `/fresh`, `/profile`, `/settings`, `/welcome` and `/dev/**` |

- **Watch for:** the app pages are not blocked in robots.txt on purpose: Google must fetch a page to see its `noindex`. The sitemap is static, so a new public page has to be added by hand. `/try/<slug>` keeps its own `noindex` meta and is not in the sitemap.

### G3. Site-wide share defaults

| File | Why it changed |
|---|---|
| [nuxt.config.ts](../../nuxt.config.ts) | `app.head.meta` adds `og:site_name` "Pursio" and `twitter:card` `summary_large_image` on every page |

### G4. Description, canonical and Open Graph on pricing and legal pages

| File | Why it changed |
|---|---|
| [app/pages/pricing.vue](../../app/pages/pricing.vue) | Adds canonical, description and Open Graph tags |
| [app/utils/pricing-copy.ts](../../app/utils/pricing-copy.ts) | New `metaDescription` string for /pricing |
| [app/components/landing/LegalPage.vue](../../app/components/landing/LegalPage.vue) | Canonical from the route path; description and Open Graph from the document's `intro`, so `/privacy`, `/terms` and `/refund` all get them |

## Decisions

1. **Should `/new` be indexed?** Decided 2026-11-29 by the agent, open to the owner: `noindex`, because the landing is the page meant for search and `/new` is a bare input. Reverse by removing `/new` from the list in `nuxt.config.ts` and adding it to the sitemap.

## Not changed on purpose

- `public/og.png` is still missing; the landing's `og:image` points to it. The owner supplies the 1200×630 image.
- `theme-color` is `#2A231E` in `nuxt.config.ts` and `#C63F23` in `site.webmanifest`; left as is, since it is a design choice.
- No `og:image` on pricing and legal pages, since there is no image to point to yet.

## Verification

- **Run:** `yarn typecheck` passed; `yarn test` 1571 passed, 16 skipped; `yarn build` passed (before G2–G4). With `yarn dev` and `curl`: `/`, `/pricing` and `/privacy` each render one title, description, canonical, `og:*` set and `twitter:card`, with no duplicates; `/path`, `/new` and `/settings` answer `X-Robots-Tag: noindex`, and `/` and `/pricing` do not; `/robots.txt` and `/sitemap.xml` are served.
- **Not run:** Vercel deploy (the `X-Robots-Tag` headers come from Nitro's Vercel route config), Google Rich Results Test.

## Manual checks before release

- [ ] After deploy, `curl -I https://pursio.fun/path` shows `x-robots-tag: noindex`.
- [ ] Run https://search.google.com/test/rich-results on https://pursio.fun/ and confirm the WebSite item.
- [ ] In Search Console, submit `https://pursio.fun/sitemap.xml` and request indexing of the home page.

## Follow-ups

- Add `public/og.png` (1200×630).
