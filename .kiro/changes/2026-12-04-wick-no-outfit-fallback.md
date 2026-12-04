# Changes: Wick wears no outfit when none fits the hobby

On 2026-12-04 the owner asked: when Wick cannot find a proper costume for the hobby, it must wear nothing and appear as the default Wick. Before this change, the AI was told to pick the closest outfit and to use `explorer` when none fitted, and the app drew `explorer` for any value it did not know.

- **Repos and branches:** `pursio` `main`
- **State:** uncommitted
- **Size:** 13 files changed, 1 added, in 3 groups

## Review order

1. G1: the default value. The other groups depend on it.
2. G2: what the AI is told. This decides what new paths get.
3. G3: documents that named the old default.

## Groups

### G1. The default outfit is "none"

`none` joins the list of values the AI may return, and it replaces `explorer` as the default. The app reads a value it does not know as `none`.

| File | Why it changed |
|---|---|
| [shared/utils/mascot-sets.ts:13](../../shared/utils/mascot-sets.ts#L13) | `MASCOT_SETS` gains `'none'`, so the answer "no outfit fits" passes the profile check. `DEFAULT_MASCOT_SET` is `'none'`, so an intake answer with an unknown outfit gives no outfit |
| [app/utils/wick.ts:70](../../app/utils/wick.ts#L70) | `toWickOutfit` returns the shared default for an unknown value, so the path, the profile, the build page and the sample page all draw Wick without an outfit |
| [app/components/path/PathView.vue:78](../../app/components/path/PathView.vue#L78) | Comment only: it named the old fallback |
| [tests/unit/wick-outfit.test.ts](../../tests/unit/wick-outfit.test.ts) | New. Every listed value is kept, an unknown value gives `none`, and every outfit except `none` has a drawing |
| [tests/unit/path-intake-sanitizer.test.ts:73](../../tests/unit/path-intake-sanitizer.test.ts#L73) | The unknown-outfit case now expects `none`. A new case keeps `none` and `explorer` as they are |

- **Related, not changed:**
  - [app/components/mascot/wick.vue:41](../../app/components/mascot/wick.vue#L41) already draws no accessory for `none`.
  - [shared/utils/learner-profile.ts:146](../../shared/utils/learner-profile.ts#L146) uses `DEFAULT_MASCOT_SET` and `z.enum(MASCOT_SETS)`, so it follows the new list without an edit.
  - [server/utils/intake-handlers.ts:64](../../server/utils/intake-handlers.ts#L64): the schema sent to the provider takes any string for `mascotSet`, so `none` needs no schema change.
  - [shared/utils/skill-tree-schema.ts:31](../../shared/utils/skill-tree-schema.ts#L31): `mascot.set` is any text that is not empty, so `none` loads.
- **Watch for:** in the trail and halloween themes, Wick without an outfit wears the hat of the theme ([wick.vue:42](../../app/components/mascot/wick.vue#L42)). That is how Wick already looks in those themes on the empty Quests page. In the boulder theme Wick is bare.

### G2. The AI picks an outfit only when it clearly fits

| File | Why it changed |
|---|---|
| [server/prompts/intake.md:33](../../server/prompts/intake.md#L33) | "Pick the closest" became "pick the outfit that clearly fits". `explorer` is limited to outdoor hobbies of exploring. When none fits, the answer is `none`. Two examples say that a related hobby is not a fit (piano is not `guitar`, chess is not `reading`) |
| [server/prompts/skill-tree.md:41](../../server/prompts/skill-tree.md#L41) | The same rule for `mascot.set` of a tree |

- **Watch for:** the two prompts hold the same sentence. Change them together.

### G3. Documents that named the old default

| File | Why it changed |
|---|---|
| [.kiro/specs/path-intake/scenarios.md:156](../specs/path-intake/scenarios.md#L156) | Row B10: a hobby that no outfit fits, or an unknown value, gives Wick without an outfit. Owner decision 41 added |
| [.kiro/specs/path-intake/requirements.md:39](../specs/path-intake/requirements.md#L39) | Glossary: `none` is the default of Mascot_Set |
| [.kiro/specs/path-intake/design.md:168](../specs/path-intake/design.md#L168) | Sanitizer rule 7 and the prompt summary name `none` |
| [.kiro/specs/sample-path/requirements.md:67](../specs/sample-path/requirements.md#L67) | Requirement 2, criterion 6: an unknown `mascot` gives no outfit |
| [.kiro/specs/sample-path/design.md:138](../specs/sample-path/design.md#L138) | The same, in the converter notes |
| [docs/PROJECT.md:17](../../docs/PROJECT.md#L17) | `explorer` is no longer called the fallback |
| [CHANGELOG.md](../../CHANGELOG.md) | One line under Unreleased, Changed |

## Decisions

1. **What does Wick wear when no outfit fits?** Decided 2026-12-04 by the owner: nothing. Wick appears as the default Wick.
2. **Does the explorer outfit stay?** Not decided by the owner. The agent kept it as an outfit the AI may pick for outdoor hobbies of exploring, because the birdwatching sample uses it on purpose and the request was about the fallback, not about removing an outfit. The other option is to draw every `explorer` value as no outfit; see Follow-ups.
3. **Does the AI still pick the closest outfit?** Not decided by the owner. The agent read "a proper costume" as an outfit that fits the hobby itself, so piano no longer gets the guitar. If related hobbies should share an outfit (ukulele and guitar, baking and cooking), the examples in the two prompts are the place to say so.

## Not changed on purpose

- **Paths that are already built.** Their stored `mascot.set` is not changed. A path that got `explorer` as the old fallback keeps the explorer hat, because the stored value does not say whether the AI chose it or fell back to it.
- **The birdwatching sample** ([data/samples/birdwatching.json:4](../../data/samples/birdwatching.json#L4)) keeps `explorer`.
- **The explorer drawing** and its row on `/dev/wick` stay.
- **Older design notes** that describe the first fallback ([ai-skill-tree-generation/design.md:773](../specs/ai-skill-tree-generation/design.md#L773), [new-hobby-page/design.md:20](../specs/new-hobby-page/design.md#L20)) are history and were left as written.

## Verification

- **Run:** `npx vitest run`: 168 files passed and 1 skipped, 1675 tests passed and 20 skipped. `yarn typecheck`: exit code 0.
- **Not run:** lint, because the project has no ESLint config. The prompts were not tried against a model, so which outfit the AI now returns for a given hobby is not measured. Wick was not looked at in the running app.

## Manual checks before release

- [ ] Build a new path for chess or piano: Wick has no outfit in the intake panel, on the ready card, on the path and on the profile.
- [ ] Build a new path for guitar and for cooking: Wick wears the guitar and the chef hat as before.
- [ ] Build a new path for hiking: Wick wears the explorer hat.
- [ ] Open `/try/birdwatching`: Wick wears the explorer hat.

## Follow-ups

- If paths built before this change should also lose the explorer hat, `toWickOutfit` can read `explorer` as `none`. This also takes the hat from hiking paths and from the birdwatching sample, so it needs the owner's decision.
