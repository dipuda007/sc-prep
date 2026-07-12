# System Commands Prep — IITM BS Diploma

Complete self-study app for the System Commands course: **Quiz 1 → OPPE → End Term**.

## How to use

Open **`index.html`** in any browser. Works fully offline. Progress, best mock scores and
dark-mode preference are saved in the browser (localStorage).

## What's inside

| Part | Files | What |
|---|---|---|
| Lessons | `w1.html` … `w11.html` | All 11 weeks taught from zero (matches the current course portal week-by-week) |
| Question banks | `qb1.html` … `qb11.html` | 180+ questions with full explanations (graded assignments + real papers) |
| Quiz 1 mocks | `mock-q1-1.html`, `mock-q1-2.html` | 58 timed auto-graded questions, **weeks 1–4 only** — modelled on the Mar-2026 and Oct-2025 real papers |
| End Term mocks | `mock-et-1.html`, `mock-et-2.html` | 2 × 20 questions × 5 marks — modelled on the Dec-2025 and Aug-2025 real papers |
| OPPE | `oppe.html` | Format, strategy, worked solutions to real 2022/2024 OPPE problems + 12 community practice sets |
| Mock terminal | `terminal.html` + `term.js` | Simulated bash in the browser: pipes, redirection, links, chmod, globs, brace expansion — 8 auto-checked tasks incl. the real 2024 OPPE structure |

## Study order

1. **Stage 1 (Quiz 1):** w1→qb1→w2→qb2→w3→qb3→w4→qb4 → both Q1 mocks (60 min, no notes).
2. **Stage 2 (OPPE):** w5–w7 + question banks → OPPE centre → mock terminal → then REAL practice in WSL (`wsl --install`, then clone github.com/BriskAM/SC-E).
3. **Stage 3 (End Term):** w8–w11 + banks → both ET mocks.

## Sources used to build this

- Course portal export (system_commands.html, weeks 1–11)
- Real Quiz 1 papers: 15 Mar 2026, Oct 2025 (QIM3)
- Real End Term papers: 18 Dec 2025, Aug 2025 (QDF3)
- Week-wise graded assignments (PA/GA)
- Real OPPE questions (2022 sets, May 2024) + BriskAM/SC-E practice repo
