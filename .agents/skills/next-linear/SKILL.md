---
name: next-linear
description: >-
  Starts the next Linear ticket in a sequential or dependent plan using stacked branching: branches from develop for the first ticket (or when the previous ticket is already merged into develop), and branches from the previous ticket branch (nero-N) when it is not yet merged so dependent work is never lost.
---

# Start Next Linear Ticket (Stacked Branching)

Use this skill when moving to the next Linear ticket in a multi-ticket plan, especially when tickets depend on each other.

---

## 1. Branch Selection Rule (Prevent Context Loss)

Before creating the branch for the next ticket (`nero-<next>`):

1. **Check the current branch and git history**:
   ```powershell
   git branch --show-current
   git status --short
   ```
2. **Determine the base branch**:
   - **First ticket in the plan** (no predecessor ticket):
     - Base = `develop` (`git checkout develop; git pull origin develop`).
   - **Subsequent / dependent ticket** (after `nero-<prev>`):
     - Check if `nero-<prev>` is already merged into `develop`:
       ```powershell
       git branch --merged develop
       ```
     - **If `nero-<prev>` IS merged into `develop`** -> pull latest `develop` and branch from `develop`:
       ```powershell
       git checkout develop
       git pull origin develop
       git checkout -b nero-<next>
       ```
     - **If `nero-<prev>` is NOT yet merged into `develop`** -> branch directly from `nero-<prev>` so all prior ticket code and context stay intact:
       ```powershell
       git checkout nero-<prev>
       git checkout -b nero-<next>
       ```
   - **Never** branch a new dependent ticket from an older `develop` if `nero-<prev>` hasn't landed there yet.

---

## 2. Sync Linear Before Coding

1. Fetch the target ticket via `get_issue` (`NERO-<next>`) and read every checklist item.
2. Set the ticket status to **`In Progress`** (`save_issue`) if it is still in `Backlog` / `Todo`.
3. Confirm the parent/master ticket (e.g., `NERO-57`) is **`In Review`** or **`In Progress`**.

---

## 3. Implement & Wait for Approval Gate

1. Implement the ticket strictly following **`write-clean-code`** (and **`api-response-standard`** when applicable).
2. Write unit/integration tests for the new behavior and run `pytest` / `typecheck`.
3. **Do NOT commit, push, or move to the next ticket automatically** — present a concise summary and wait for user review / **`verify-before-ship`** / **`ship-and-sync-linear`**.
