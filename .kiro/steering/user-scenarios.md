---
inclusion: always
---

<!-- Copy of ~/workbench/steering/user-scenarios.md. Edit it there, then run ~/workbench/sync-steering.sh. -->

# User Scenarios Come First

> **Type:** process rule (global). **Owns:** the per-feature documents in `.kiro/specs/<feature>/`: `scenarios.md` first, then `requirements.md`, `design.md` and `tasks.md`.

Every new feature spec starts with a user scenarios table, before any requirement is written.

Bug fixes follow `bug-fixes.md` instead, with one `changes.md` per batch.

## Order of documents in `.kiro/specs/<feature>/`

1. `scenarios.md`: every user scenario of the feature (this file type).
2. `requirements.md`: written only after the owner has confirmed the scenarios.
3. `design.md`
4. `tasks.md`

When asked to start a new spec, create `scenarios.md` first and stop for the owner's review. Do not write `requirements.md` until the owner confirms the scenarios.

## How to build the scenarios table

1. List the dimensions that change the outcome for the user, for example:
   - the account's state before the action (new user, existing plan, expired plan, trial, role or user type);
   - quantity (one item or several, and in what order);
   - platform, store, storefront country and language;
   - timing (before or after another event, repeated actions, actions on two devices at once);
   - failures (network, missing configuration, third-party limits).
2. Write one row per combination that leads to a different result. Merge combinations that lead to the same result into one row and say so.
3. Group the rows by phase of the user journey (for example: getting it, using it, later).
4. Give each row a stable ID (`A1`, `A2`, `B1`...). Never renumber an ID once requirements refer to it; add new rows at the end of their group.

Each row has these columns:

| Column | Content |
|--------|---------|
| ID | Stable scenario ID |
| Starting state | Who the user is and what they have before the action |
| Action | What the user (or the system) does |
| Expected result | What the user sees and what the system records |
| Covered by | Requirement numbers, `new` while not yet written, or `out of scope` |
| Status | `Confirmed`, `Open` (needs a decision or a check), or `Out of scope` |

Above the tables, add a `## Diagrams` section in Mermaid:

- **Use cases** (always): a `flowchart LR` in use-case style. Actors are circles `(("Actor"))`, use cases are ovals `(["Use case<br/>scenario IDs"])` inside a `subgraph` for the system boundary, and "includes" relations are dotted arrows. Each use case lists the scenario IDs it covers.
- **Decision flows** (when the outcome depends on conditions): a `flowchart TD` per journey phase, ending in boxes that name the scenario IDs.
- **State diagram** (when a record has statuses): a `stateDiagram-v2` with the scenario IDs on the transitions.

When a scenario row is added or changed, update the diagrams in the same change.

Below the tables, keep:

- **Owner decisions**: each answer the owner gave, with its date.
- **Open decisions**: each question still open, with the scenario IDs it affects and a recommendation.
- **To verify**: facts about third-party systems that are assumed but not yet checked.

## Rules for the later documents

- Every scenario is covered by at least one requirement, or is marked `Out of scope` with a reason.
- `requirements.md` links to `scenarios.md` in its introduction, and fills the "Covered by" column when it is written.
- The manual test matrix in `requirements.md` (or `design.md`) has at least one row per confirmed scenario.
- When a requirement changes the expected result of a scenario, update the scenario row in the same change.
