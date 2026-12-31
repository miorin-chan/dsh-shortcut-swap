# Agent Guidelines

Bundle-specific rules for `@miorin/dsh-shortcut-swap`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, `plugins/AGENTS.md`, and `.agents/skills/`.

## Scope

This bundle stores command pairs locally and swaps their live bindings only on an explicit click in its detail page.
Keep plugin controls out of General Settings.
Enabling, disabling or editing pairs must leave shortcuts alone.
The [maintenance guide](docs/README.md) records the slot placement, swap/rollback rules, and verification.

## Documentation and locales

- Read [DESIGN.md](DESIGN.md) before changing product behavior, and index implementation notes
  and verification records in [docs/README.md](docs/README.md).

## Structure and boundaries

- Update the read-only `atlas/settings.json` detail declaration when the public metadata changes.
