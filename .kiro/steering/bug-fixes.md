---
inclusion: always
---

<!-- Copy of ~/workbench/steering/bug-fixes.md. Edit it there, then run ~/workbench/sync-steering.sh. -->

# Bug Fixes and the Bug Ledger

> **Type:** process rule (global). **Owns:** `KNOWN_BUGS.md`, a project-wide document, and the bug sections of a batch's `changes.md` (per batch; its general format is in `change-summaries.md`).

Bug fixes don't use the feature documents (`scenarios.md`, `requirements.md`, `design.md`, `tasks.md`) or Kiro's `bugfix.md`. Two records cover them:

1. **`KNOWN_BUGS.md`**, the ledger: what is broken in the project right now, and the history of every bug fixed or accepted. Read it to know the project's state at any time.
2. **The batch's `changes.md`**: the scenarios, causes, decisions and files of one batch of fixes.

## The ledger (`KNOWN_BUGS.md`)

- Every repo that ships code has one at its root. Create it when the first bug is found. The project's steering names the repos.
- One entry per bug, open, fixed or accepted. Never delete an entry; move it between sections.
- **IDs:** `<REPO>-<AREA>-NN`, such as `APP-AUTH-03` or `BE-SEC-01`. Never reuse or renumber one.
- **Severity:** **Critical** can be exploited without an account; **High** hits users on the main path or exposes data; **Medium** is a wrong result or a dead end in a less common path; **Low** is minor or latent.
- **Sections, in this order:**
  1. **Bugs with a test:** a summary table (ID, severity, one line), then one entry per bug.
  2. **Bugs without a test yet:** a table with where, what, and a suggested fix, for bugs found by reading.
  3. **Accepted risks:** bugs the owner decided to keep.
  4. **Fixed:** the timeline of each fixed bug.
- **Bug tests:** an open bug gets a unit test that asserts the correct behaviour and is marked to fail (`it.fails` in Vitest, `it.failing` in Jest). Its name starts with `BUG-<ID>:`. The suite stays green while the bug exists, and `-t "BUG-"` lists them all.
- **A bug found while doing other work** goes into the ledger, with a failing test when it is cheap to write. Don't fix it silently inside unrelated work.

Open entry:

```markdown
### <ID> · <Severity> · <One-line description>
- **Where:** <file:line, and the conditions>
- **What happens:** <what the user sees, and why>
- **Fix:** <suggested fix>
- **Tests:** <test files>
```

Fixed entry:

```markdown
### <ID> · <Severity> · <One-line description>
- **Introduced:** <commit> (<date>), shipped in <first release> — or "unknown"
- **Fixed in:** <commit>, <first release or deploy date> — or "pending"
- **Impact while it existed:** <what users saw>
- **Data / analytics impact:** <records or metrics wrong for that period, or "none">
- **Fix:** <one line>. Details: `<path to changes.md>`, <group>
- **Tests:** <test files>
```

Find the introducing commit with `git log -S"<code>" --reverse -- <file>`, and the first release with `git tag --contains <commit> --sort=v:refname | head -1`. Don't let a hard-to-find "Introduced" block a fix; write "unknown".

Accepted-risk entry:

```markdown
### <ID> · <New severity> (was <old>) · <One-line description>
- **Introduced:** <commit> (<date>), shipped in <first release>
- **Decision:** accepted on <date> by the owner, because <reason>. Details: `<path to changes.md>`, decision <n>
- **What remains:** <the risk that is left>
- **Mitigation:** <what limits it, or "none">
- **Revisit when:** <the condition that would change the decision>
- **Tests:** <tests of the accepted behaviour>
```

When a bug is accepted, remove its `BUG-` tests or turn them into tests of the accepted behaviour.

## Fixing bugs

1. **Plan, then stop.** Write the batch's `changes.md` with the scenarios, one planned group per bug (cause and planned change) and the open decisions. Stop for the owner's review before changing code. A decision the owner already made in chat is recorded once, after the code, not as Planned first.
2. **Fix one bug at a time.** Each fix includes:
   - the code change;
   - the regression test: flip `it.fails` / `it.failing` to `it` and drop the `BUG-…:` prefix;
   - its ledger entry moved to **Fixed** (or **Accepted risks**);
   - its group in `changes.md` filled in and set to Done;
   - a `CHANGELOG.md` entry if users notice the change.
3. **After each fix**, run the full unit suite and lint on the changed files.

## Which bugs get a full group in `changes.md`

A bug gets its own group (cause, files, "Must not change") when at least one of these holds:

- The fix changes behaviour that something else relies on, so "Must not change" has to be written down.
- The fix needs a decision or a trade-off from the owner.
- It touches auth, payments or personal data (children's data above all).
- Existing data needs cleanup or a migration.

Any other bug (a one-line fix, or a wrong label) gets one line under **Small fixes** in `changes.md` and its ledger entry. The commit and the regression test are its record.
