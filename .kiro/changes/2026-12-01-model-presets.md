# Changes: Claude 5.5 model presets, keep saved keys on a retired preset

The Anthropic Model_Presets still listed Claude 4.x models while Pursio runs on `claude-haiku-5-5`. Changing the list alone would have deleted the saved settings, own API key included, of every learner on a 4.x preset: a preset outside the list counted as invalid, and an invalid stored value is removed.

- **Repos and branches:** `pursio` (main)
- **State:** uncommitted
- **Size:** 4 files changed, 1 added, in 2 groups

## Review order

1. G2: the stored-settings rule, the part that needs judgement.
2. G1: the list itself, mechanical.

## Groups

### G1. Claude 5.5 presets, Haiku first

| File | Why it changed |
|---|---|
| [shared/utils/llm.ts:6](../../shared/utils/llm.ts#L6) | Anthropic presets become `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. The first entry is the provider default (Req 11.3), so Haiku 5.5 is the default for a learner's own key, matching the server's model |
| [README.md](../../README.md) | The `NUXT_LLM_MODEL` example names `claude-haiku-5-5` as the default |
| [CHANGELOG.md](../../CHANGELOG.md) | Unreleased, Changed: the new models and the kept key |

- **Related, not changed:** [app/pages/settings.vue:136](../../app/pages/settings.vue#L136) (dropdown and provider switch read the list), [nuxt.config.ts](../../nuxt.config.ts) (`llmIntakeModelAnthropic` was already `claude-haiku-5-5`).
- **Not changed:** the OpenAI presets. `.env.example`: the env-file hook blocks it for the agent; the owner checks that it names `claude-haiku-5-5`.

### G2. A retired preset switches to the default instead of wiping the settings

Decision (owner, 2026-12-01): a stored preset that is no longer listed becomes the provider's first preset; provider, custom model and API key are kept.

| File | Why it changed |
|---|---|
| [app/utils/llm-settings.ts:16](../../app/utils/llm-settings.ts#L16) | Drops the `refine` that made an unlisted preset invalid |
| [app/utils/llm-settings.ts:63](../../app/utils/llm-settings.ts#L63) | `parseStoredSettings` replaces an unlisted preset with the provider's first; the value is not `invalid`, so `loadSettings` no longer removes it |
| [tests/unit/llm-settings.test.ts](../../tests/unit/llm-settings.test.ts) | New. Retired preset keeps key and custom model and is not removed; a listed preset is kept; shape mismatches still reset and remove (Req 11.7); Anthropic default is Haiku 5.5 |

- **Spec:** Req 11.7 of [ai-skill-tree-generation](../specs/ai-skill-tree-generation/requirements.md) resets settings that "do not match the LLM_Settings shape". The code had also treated an unlisted preset as a mismatch; it no longer does. The spec text is unchanged (Kiro owns it).
- **Watch for:** the settings page saves the loaded settings, so the stored preset is rewritten to the default on the first visit to Settings.

## Verification

- **Run:** `yarn vitest run tests/unit/llm-settings.test.ts`: 7 passed. `yarn vitest run`: 162 files passed, 1 skipped; 1578 tests passed, 16 skipped. `yarn typecheck`: no errors.
- **Not run:** a real call to the Claude 5.5 models with an own key; the settings page in a browser with a stored 4.x preset.

## Manual checks

- [ ] In the browser, set `pursio-llm-settings:v1` to an Anthropic setting with `claude-sonnet-4-5` and a key, reload Settings: the model shows Claude Haiku 5.5 and the key is still there.
- [ ] "Test" on Settings with an own Anthropic key succeeds for each of the three models.
