---
name: ship-and-sync-linear
description: >-
  Commit current codebase changes, sync/merge with the target parent branch (such as develop or nero-N, never main unless explicitly requested), push to origin, and update the corresponding Linear sub-ticket and master ticket checklists/statuses.
---

# Ship Code & Sync Linear

Use this skill when the user approves shipping the current ticket's changes (commit, branch sync/back-merge, push, and Linear update).

---

## Rules

1. **Never push to `main`** unless the user explicitly instructs you to push to `main`. Default parent branch is `develop` (or a specified `nero-N` parent branch).
2. **Never commit secrets or untracked noise** (`.env`, credentials, local logs).
3. **Never add `R1`–`Rn` prefixes** to Linear checklist items.
4. **Only mark a ticket `Done` when 100% of its checklist items are `[X]`** and verified.

---

## Step-by-Step Workflow

### 1. Inspect Git State
Run in the repository root (`e:\raj\codebot\codebot`):
```powershell
git status --short
git branch --show-current
```
Confirm:
- Which branch you are currently on (e.g. `nero-68`, `develop`).
- Which parent branch to sync/push to (`develop` or `nero-N`, per user instruction).

### 2. Stage & Commit Changes
1. Review `git diff --stat` to ensure only intended files for the ticket are modified.
2. Stage the changes and commit with a clear message referencing the Linear ticket ID:
   ```powershell
   git add <files>
   git commit -m "<type>(<scope>): <summary> (<TICKET-ID>)"
   ```

### 3. Sync with Parent Branch & Push
Depending on the branch topology:
- **If on a ticket branch (`nero-N`)**:
  1. Push the ticket branch:
     ```powershell
     git push -u origin <current-branch>
     ```
  2. If landing into the parent branch (`develop` or `nero-parent`):
     ```powershell
     git fetch origin
     git checkout <target-parent-branch>
     git pull origin <target-parent-branch>
     git merge --no-ff <current-branch> -m "Merge <current-branch> into <target-parent-branch>"
     git push origin <target-parent-branch>
     ```
- **If already on `develop` (or target parent)**:
  ```powershell
  git fetch origin
  git pull --rebase origin <target-parent-branch>
  git push origin <target-parent-branch>
  ```

### 4. Update Linear Ticket & Master Ticket
1. Fetch the sub-ticket (`get_issue`) and review its checklist.
2. Update the checklist (`[X]` for completed items, `[ ]` for pending items — no `R1`–`Rn` prefixes).
3. Set sub-ticket status (`save_issue`):
   - All items `[X]` -> **`Done`**
   - Any item `[ ]` -> **`In Progress`**
4. Check the parent/master ticket (e.g., `NERO-57` or `NERO-58`):
   - Update its summary checklist to reflect the sub-ticket status.
   - If any sub-ticket is still pending/in-progress -> **`In Review`**
   - If all sub-tickets are `Done` -> **`Done`**
