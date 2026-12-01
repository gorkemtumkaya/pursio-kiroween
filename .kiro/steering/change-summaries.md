---
inclusion: always
---

<!-- Copy of ~/workbench/steering/change-summaries.md. Edit it there, then run ~/workbench/sync-steering.sh. -->

# Change Summaries for AI-made Changes

> **Type:** process rule (global). **Owns:** `changes.md`, one per batch of code changes (feature, bug fixes or other work). Bug fixes add the sections described in `bug-fixes.md`.

A git diff shows what changed, not why. It also does not show which files belong to the same change, or which unchanged files you need to read to judge it. Every batch of code changes made by an AI agent gets one `changes.md` that gives the owner this context for review.

For a batch of bug fixes, `changes.md` is the only batch document: it also holds the scenarios, causes, decisions and manual checks. `bug-fixes.md` says how a fix is done and how the project's `KNOWN_BUGS.md` is kept.

## When to write it

- Write it for any work that changes code, tests or config in the project. Docs-only work does not need one.
- Write it while you do the work, and finish it before you report the work as done. Do not reconstruct it from the diff afterwards.
- One file per batch, kept up to date while the batch is still uncommitted. When the owner asks for more changes in the same batch, update the file. Do not start a second one.

## Where it goes

- Work that has a spec folder (a feature, or a named batch of bug fixes): `.kiro/specs/<name>/changes.md`.
- Work without a spec (a refactor, a small request): `.kiro/changes/<YYYY-MM-DD>-<short-name>.md`.

## When to stop before writing code

- **Bug fixes:** plan in `changes.md` and stop for review first, as `bug-fixes.md` describes.
- **Any work with an open decision:** list it under **Decisions**, with a recommendation, and stop.
- **A decision the owner already made in chat:** do not write it as Planned first. Make the change, then record the decision once, with its date.

## Rules

- **Group by purpose, not by file or repo.** A group is one reason for change, such as "Apple sign-up must reject". It lists every file it touched, in every repo. A file that serves two purposes appears in both groups, with the part that belongs to each.
- **Say why each file changed, in one line.** Do not just restate the diff: "now rejects so AddChild stops" is useful, "changed the catch block" is not.
- **List related files that did not change** when the reviewer needs them to judge the change: callers, the other copy of duplicated logic, the backend resolver that produces an error code.
- **Say what you chose not to change, and why.** Examples: a bug left open, a duplicate left in place, a caller that was not updated.
- **Do not repeat a feature spec.** For a feature, link to `requirements.md` or `design.md` for the reasoning. This file is about files, review order and what was verified.
- **Make every file reference a Markdown link**, so it opens from the editor and the preview: `[src/x.ts:42](../../../<repo>/src/x.ts#L42)`, or `#L42-L51` for a range. Paths are relative to the `changes.md` file itself, not to the workspace root (`../../../` from `.kiro/specs/<name>/`, `../../` from `.kiro/changes/`). Plain backticked paths cannot be clicked. After a file's first link in a section, later mentions of it can be plain names.
- **Be honest about verification:** list what was run and what it showed, what was not run, and what can only be checked by hand.
- Once committed, add the commit hashes to the header. Do not rewrite the file after that; a later batch gets its own file.

## Bug fixes

A bug-fix batch adds these to `changes.md` (marked *(bug fixes)* in the template):

- **Scenarios:** a table with one row per case that leads to a different result, including rows for behaviour that must stay the same. Keep IDs stable once written; add new rows at the end.
- **Each group** gets a **Cause** (why it happened, with a link) and a **Must not change** list (behaviour next to the fix that must keep working), besides its file table.
- **Small fixes:** one line per small bug, instead of a group. `bug-fixes.md` says which bugs are small.
- **Manual checks** for what only a device can show.

## Template

Sections marked *(bug fixes)* are left out for other work.

```markdown
# Changes: <batch title>

<One or two sentences: what was asked and why now. For a feature, a link to its spec.>

- **Repos and branches:** `<repo>` `<branch>` for each repo touched
- **State:** uncommitted / committed in `<hash>` (per repo)
- **Status:** <n> of <m> done *(bug fixes)*
- **Size:** <n> files changed, <n> added, in <n> groups

## Scenarios *(bug fixes)*

| ID | Starting state | Action | Expected result | Bug | Status |
|---|---|---|---|---|---|
| S1 | ... | ... | ... | <bug ID> | Planned / Done / Open |

## Review order

1. <Group name>: <why to read it first; for example, the others depend on it>
2. ...

## Groups

### G1. <Purpose in a few words> (<bug or requirement IDs>, <scenario IDs>)

**Cause:** <why it happened, with a link> *(bug fixes)*. <The approach, in one or two sentences.>

| File | Why it changed |
|---|---|
| [<repo>/src/x.ts:42](../../../<repo>/src/x.ts#L42) | ... |
| [<repo>/src/x.test.ts](../../../<repo>/src/x.test.ts) | ... |

- **Must not change:** <behaviour next to the fix that must keep working> *(bug fixes)*
- **Related, not changed:** [path](../../../<repo>/path) (why it matters to this group)
- **Watch for:** <the risky part, an edge case or a behaviour change a reviewer should check>

## Small fixes *(bug fixes)*

- <bug ID>: <one line>. [<test file>](../../../<repo>/<test file>)

## Decisions

1. **<question>** Decided <date>: <answer and reason>. Or, while open: <options and a recommendation>. Affects <scenario IDs>.

## Not changed on purpose

- <What was left as it is, and why>

## Verification

- **Run:** <commands and results, such as test counts, lint and type-check numbers compared with before>
- **Not run:** <for example, no component tests; vue-tsc not installed>

## Manual checks before release

- [ ] S1: <what to do on a device and what to see>

## Follow-ups

- <Work that came out of this batch and is not done>
```
