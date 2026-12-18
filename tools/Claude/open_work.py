#!/usr/bin/env python3
"""Lists the work in flight in this repo: epics Active on main, epic worktrees,
unmerged epic branches, uncommitted files in the main checkout. An Active epic whose
only open task is its Check in play task is listed apart, as waiting on the designer.

Wired as a Claude Code SessionStart hook in .claude/settings.json, so every session
starts knowing what else is open; its output goes into the session's context.
Also run by hand: python3 Tools/Claude/open_work.py
Active epics come from the Doit board's CLI (node $DOIT, default ~/Repos/doit/bin/doit.js);
without it the list leaves them out.
Rule in <Docs>/Standard/Core/01-Tasks.md, Parallel work.
"""
import datetime as dt
import json
import os
import pathlib
import re
import subprocess
import sys

SHOWN_PATHS = 5
STALE_DAYS = 7
# The Doit board's CLI; epics and tasks live in its board.db (Core/01-Tasks.md, The board).
DOIT = os.environ.get("DOIT") or os.path.expanduser("~/Repos/doit/bin/doit.js")
EPIC_ROW = re.compile(r"^(EPIC-\d+)\s+(\w+)\s+\d+/\d+\s+(.*)$")   # a line of `doit epics <project>`
CHECK = re.compile(r"^- Check in play:\s*(T-\d+\.\d+)", re.MULTILINE)   # the Test plan line naming the designer's check task


def git(*args, cwd, strip=True):
    result = subprocess.run(["git", *args], cwd=cwd, text=True, capture_output=True)
    if result.returncode != 0:
        return None
    return result.stdout.strip() if strip else result.stdout


def dirty(cwd):
    out = git("status", "--porcelain", cwd=cwd, strip=False) or ""
    return [line[3:] for line in out.splitlines() if line.strip()]


def describe_dirty(paths):
    shown = ", ".join(paths[:SHOWN_PATHS]) + (", ..." if len(paths) > SHOWN_PATHS else "")
    return f"{len(paths)} uncommitted ({shown})"


def last_commit_age(branch, cwd):
    stamp = git("log", "-1", "--format=%ct", branch, cwd=cwd)
    if not stamp:
        return None
    return (dt.datetime.now() - dt.datetime.fromtimestamp(int(stamp))).days


def branch_state(branch, base, cwd):
    """'N commits not on main, last commit D days ago', plus a stale mark."""
    ahead = git("rev-list", "--count", f"{base}..{branch}", cwd=cwd) or "?"
    age = last_commit_age(branch, cwd)
    text = f"{ahead} commits not on {base}"
    if age is not None:
        text += f", last commit {age} days ago"
        if age > STALE_DAYS:
            text += " (stale?)"
    return text


def doit(*args):
    """The Doit CLI's output, or None when node or the CLI is missing or refuses."""
    try:
        result = subprocess.run(["node", DOIT, *args], text=True, capture_output=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


def board_project(main_root):
    """The id of the Doit project whose docs folder is inside this repo, or None."""
    for line in (doit("projects") or "").splitlines():
        parts = line.split("  ")
        if len(parts) < 2:
            continue
        docs = pathlib.Path(parts[-1].strip()).expanduser().resolve()
        if docs == main_root or main_root in docs.parents:
            return parts[0].strip()
    return None


def waits_on_check(project, epic):
    """The Check in play task's id when it is the epic's only open task, else None."""
    check = CHECK.search(doit("epic", "show", project, epic, "--section", "Test plan") or "")
    if not check:
        return None
    try:
        tasks = json.loads(doit("list", "--project", project, "--epic", epic, "--state", "open", "--json") or "[]")
    except ValueError:
        return None
    open_ids = [task["ref"].split("/", 1)[-1] for task in tasks]
    return check.group(1) if open_ids == [check.group(1)] else None


def active_epics(main_root, base):
    """[(number, title, when, check)] for the project's epics the board lists as Active;
    check is the Check in play task's id when nothing else in the epic is open."""
    project = board_project(main_root)
    if not project:
        return []
    found = []
    for line in (doit("epics", project) or "").splitlines():
        row = EPIC_ROW.match(line)
        if not row or row.group(2) != "Active":
            continue
        epic, number, name = row.group(1), row.group(1).split("-")[1], row.group(3).strip()
        stamp = git("log", "-1", "--format=%ct", f"--grep=^T-{number}\\.", base, cwd=main_root)
        if stamp:
            age = (dt.datetime.now() - dt.datetime.fromtimestamp(int(stamp))).days
            when = f"last task commit {age} days ago" + (" (stale?)" if age > STALE_DAYS else "")
        else:
            when = "no task committed yet"
        found.append((number, f"{epic}: {name}", when, waits_on_check(project, epic)))
    return found


def main():
    start = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir", cwd=start)
    here = git("rev-parse", "--show-toplevel", cwd=start)
    if not common or not here:
        return  # not a git repo: nothing to report
    main_root = pathlib.Path(common).parent.resolve()
    here = pathlib.Path(here).resolve()
    base = "main" if git("rev-parse", "--verify", "--quiet", "main", cwd=main_root) else "master"

    lines = []
    worktree_branches = set()
    path = branch = None
    porcelain = (git("worktree", "list", "--porcelain", cwd=main_root) or "").splitlines() + [""]
    for line in porcelain:
        if line.startswith("worktree "):
            path = pathlib.Path(line.split(" ", 1)[1]).resolve()
        elif line.startswith("branch "):
            branch = line.split(" ", 1)[1].replace("refs/heads/", "")
        elif line == "" and path:
            mine = "  <- this session" if path == here else ""
            if path == main_root:
                parts = []
                if branch != base:
                    parts.append(f"on '{branch}', not {base}")
                if path.exists():
                    files = dirty(path)
                    if files:
                        parts.append(describe_dirty(files))
                if parts:
                    lines.append(f"- main checkout {path}: {'; '.join(parts)}{mine}")
            else:
                worktree_branches.add(branch)
                parts = [branch_state(branch, base, main_root)] if branch else ["detached HEAD"]
                if not path.exists():
                    parts.append("missing on disk (git worktree prune)")
                else:
                    files = dirty(path)
                    if files:
                        parts.append(describe_dirty(files))
                lines.append(f"- {branch or '(detached)'} in worktree {path}: {'; '.join(parts)}{mine}")
            path = branch = None

    in_worktrees = {b.split("/", 1)[1].split("-")[0] for b in worktree_branches if b and b.startswith("epic/")}
    waiting = []
    for number, title, when, check in active_epics(main_root, base):
        if number in in_worktrees:
            continue
        if check:
            waiting.append(f"- {title}: built, only {check} (Check in play) is open")
        else:
            lines.insert(0, f"- {title}: Active on {base}, {when}")

    unmerged = git("branch", "--list", "epic/*", "--no-merged", base, "--format=%(refname:short)", cwd=main_root) or ""
    for name in unmerged.splitlines():
        if name and name not in worktree_branches:
            lines.append(f"- {name}, no worktree: {branch_state(name, base, main_root)}")

    repo = main_root.name
    if not lines:
        print(f"Open work in {repo}: none beyond {base}.")
    else:
        print(f"Open work in {repo} (Core/01-Tasks.md, Parallel work):")
        print("\n".join(lines))
        print("Name this to the designer before starting anything beside it, and start only on their yes. "
              "Continuing the work this session was started for needs no yes.")
    if waiting:
        print("Waiting on the designer's check, not open work (the next epic needs no yes):")
        print("\n".join(waiting))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # a hook must never block a session from starting
        print(f"open_work.py failed: {error}", file=sys.stderr)
