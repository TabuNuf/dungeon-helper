# Project standards

This project's own rules. `Specification/Standard/` is a copy of ClaudeStandards and is never edited here. What this project adds to it, or does differently, is written in this file. Where the two differ, this file wins for this project, and the rule it replaces has a row in `Specification/Standard/Deviations.md`.
Why: a standard changed from inside each project slides, because every project sees it from its own context.

- Every rule has its why on the next line, under a heading for its subject.
- Nothing here is pushed to ClaudeStandards. A rule another project would need too is named to the designer, who decides whether it is written into the standard there. A rule that was is deleted here at the pull that brings it.
- A new rule gets a line in the Changelog at the end.

## Documentation

- `help.html` is the only user-facing manual; there is no README. A change that alters what a user does updates it in the same change.
  Why: the README and help page said the same things and drifted apart, so the README was deleted.
- A change to a module's behaviour, data shape or contract updates its file in `Specification/` in the same change; purely mechanical fixes are exempt.
  Why: code and spec that disagree leave the next session unsure which to build on.

## Changelog

- 2026-12-18: file created; added the two Documentation rules from CLAUDE.md at the standard adoption.
