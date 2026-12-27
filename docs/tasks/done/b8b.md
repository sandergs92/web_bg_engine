Task B8b: the right panel and the log. First read docs/tasks/common.md and ui_design.md section 5 ("Right panel", "Log").

1. `src/play/story.ts`: `tellStory(state, events, view | null): StoryTurn[]`, pure: turns the (already redacted) events of a session into what players would say.
   ```ts
   interface StoryLine { id: string; seat: SeatId | null; text: string; kind: "move" | "result" | "end" | "setup"; details: string[]; firstEvent: number }
   interface StoryTurn { turn: number; seat: SeatId | null; lines: StoryLine[] }
   ```
   - One group per turn; before the first turn "Setup" with one line: "The game was set up." and the details below it.
   - A player's action: its label or name as a sentence: "Player 2 played the 4 of Spades." A component move by a player: "played" from a hand, "placed" onto a grid ("Player 1 placed X on row 1, column 2."; rows and columns count from 1), else "moved … from … to …". Another action: "Player 1: Yield.".
   - Movements by rules within one move are netted: follow each named piece from its first to its last zone; pieces that end where they began are left out; zones with shownInPlay false are never named: count what goes in and out of them and tell the movement between the shown zones ("6 cards went from the Discard pile to the Tavern deck."). Nameless pieces are counted. Same origin and destination: one line; up to 3 named pieces are listed ("Jack of Hearts went to the Discard pile."), more are counted ("8 cards"). "cards", "tokens", "dice" or "pieces" by type.
   - Attribute changes of players' attributes with a readable value: "Shields: 5." ; helper attributes and helper derived values never.
   - A changed player-facing derived value with a scalar value: "Damage: 12.", with outOf from its pin "Damage: 12 of 20."; only the last value within one move.
   - Prompts are not told; an answer that is a move is told as a move, a declined optional prompt: "Player 1 passed on: <prompt>.".
   - The end: "Player 1 wins." / "You won together: Victory." as in the summary (share the wording with the summary through one function `outcomeText`).
   - Never an internal ID; when something has no name, a plain word ("a piece").
2. `src/play/SidePanel.tsx`: 320 px (280 px below 1200 px), collapsible to a 40 px rail with an icon button; remembers its state. Mantine Tabs with icons: Log, Table, Rules.
   - LogTab: ScrollArea, Mantine Timeline or a simple list per turn: a sticky turn heading ("Turn 5 · Player 2"), lines with the seat's initial in its colour; details open under a line on click (a real button with aria-expanded). Stays at the newest line unless scrolled up; then a small "Newest" button appears. aria-live polite.
   - TableTab: player-facing values that are not pinned and not per seat (name left, value right; lists are left out), and, with showScores, the scoreboard: rank, seat, score.
   - RulesTab: the rulebook's Markdown: headings, paragraphs, lists, bold and italic, tables; write a small safe renderer to React elements (no HTML injection) in src/play/markdown.tsx, or use react-markdown if you prefer (then say so in the report).
3. The debug drawer's "Complete log" uses the old eventSentence texts with event numbers and IDs, all events, in a virtualised or capped list (last 300).
Tests: test/story.test.ts with both games: exact sentences for: a placed X, a Regicide attack with Hearts (net movement, no "Healing"), a draw seen by the drawing seat and by the other one (counted, not named), a yield, a defeat, both endings; helper zones and values never named; no ID of the project in any text over the whole pinned win2 game for both viewers and with view null. test/side-panel.test.tsx. Browser: the log scrolls inside its panel and never makes the page scroll; details open with the keyboard.
