# Build plan — Parts A to E

The user lifted the stop after step 3 on 26 December. Read `rule_contract.md` before every engine task. Done tasks are one line; history is in `history.md`.
Limit: about 300 changed lines per task including tests. Split instead of compacting code.

Steps 1 to 3 are done, except the rule editors 3.11a to 3.11c, which Part E replaces. Their commits are in `history.md`.

## Part A: finish step 3 — done

- A1a, A1b `a335fcf`; A2a, A2b1 `e95344c`; A2b2 to A2b4 `cdf73aa`; A2b5 `1f24075`; A1c, A1d (see `history.md`)

## Part B: rebuild the interface — current

Read `ui_design.md` before every task here. Presentation data: `rule_contract.md` section 7.

- B1, B2 presentation data; Mantine, theme, tokens, palette: `c47d4bb`
- B4 table layout, camera, scene: done
- B5, B9 drawing of all pieces and zones; presentation data of both samples: done
- B6 choices, stage, movement: done
- B3, B7, B8a workspace state, shell, Play screen: done
- B8b, B8c side panel and log: done
- B10 screenshots script, no-IDs test, old Play code removed: done

**Stopped here for the user's reply** (the stop inside Part B): shell, Regicide Play and tic-tac-toe Play are rebuilt; before and after screenshots are in `docs/ui/`.

- B11 and later: Design mode (tree, inspector, canvas editing, templates), planned after the user's reply

## Later parts

- Part C: The King is Dead, second edition, as project JSON.
- Part D: second paper test, then update `design_doc.md` (orchestrator only).
- Part E: the rule editors from `authoring_design.md`. **Stop for the user** once tic-tac-toe is authored in the editor.
