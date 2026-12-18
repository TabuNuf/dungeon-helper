# Deviations from the standard

The rules of the standard this game does not follow, each with its reason. The sync never overwrites this file. A rule listed here is still pulled into the copy; this file says why the game sets it aside. A rule the game adds goes in `ProjectStandards.md`.

| Rule (file, section) | What this game does instead | Why | Until |
|---|---|---|---|
| `README.md`, Placeholders: `<Docs>/` is `Docs/` | The docs folder is `Specification/`; the copy is `Specification/Standard/` and Doit is registered with `--docs Specification` | The spec files are named across CLAUDE.md, help.html and code comments; Tabu chose to keep the name at adoption, 2026-12-18 | A rename when no work is in progress, or never |
| `Core/Starter/`: scripts in `Tools/Claude/` | They live in `tools/Claude/`, and the hooks in `.claude/settings.json` point there | The repo already had `tools/`; on macOS's case-insensitive disk `Tools/` is the same folder, so git tracks it as `tools/` and a `Tools/` path would break on a case-sensitive checkout | Never |
| `App/Templates/`: `<Docs>/Design/Design.md` and `<Docs>/Architecture.md` | `Specification/README.md` is the design doc and index; `Specification/ARCHITECTURE.md` is the architecture | Both existed and are kept in sync with the code; a second pair would be two sources of truth | Never |
