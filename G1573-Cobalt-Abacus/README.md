# G1573 – Cobalt Abacus

A responsive, browser-based strategy puzzle set in an underground cobalt mine. Balance each abacus column to its target, manage a limited move budget, and descend through five increasingly difficult sectors.

## About the Game

Players select and move beads manually to reach exact column sums. The mine introduces magnetic tremors in the later levels, while score, move refunds, unlocks, achievements, and expedition statistics track progress.

## Features

- Five playable levels, from Cobalt Training Mine to Master Cobalt.
- Interactive bead selection, rail movement, and active/resting controls.
- Per-column target sums, a visible move budget, and one-time exact-match refunds.
- Magnetic ore tremors in Levels 3–5, with warnings and brief control interruptions.
- Automatic level progression, score tracking, saved unlocks, and best scores.
- Eight achievements, expedition statistics, an interactive tutorial, and contextual hints.
- Original synthesized sound effects and background music, with volume and animation settings.
- Responsive layouts and keyboard, mouse, and touch-friendly controls.
- Reduced-motion support and accessible button labels and status messages.

### Level Outline

| Level | Name | Column targets | Starting moves | Tremors |
|---|---|---:|---:|---|
| 1 | Cobalt Training Mine | 5, 5 | 12 | None |
| 2 | Crystal Abacus | 8, 6, 7 | 17 | None |
| 3 | Magnetic Mine | 7, 8, 9 | 20 | Mild |
| 4 | Deep-Core Challenge | 6, 7, 8, 9 | 23 | Moderate |
| 5 | Master Cobalt | 6, 7, 8, 9, 10 | 26 | Challenging |

## Technologies Used

- HTML5 and semantic HTML.
- CSS3 for layout, responsive styling, and interface effects.
- JavaScript ES modules for game, UI, input, and audio logic.
- HTML5 Canvas 2D for the abacus board and mine artwork.
- Web Audio API for synthesized music and sound effects.
- `localStorage` for progress, achievements, statistics, and preferences.

## How to Run

Open the project folder in VS Code. You can launch `index.html` with the Live Server extension, or serve the project with Python's built-in static server. From the project root, run:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000/` in a modern browser. Opening `index.html` directly may be blocked by browser security because the game uses JavaScript modules.

No build step, package installation, or third-party runtime dependency is required.

## Detailed Gameplay and Rules

- Choose **Play Game** to start a fresh Level 1 journey, **Continue** to open the highest unlocked sector, or **Level Selection** to enter any unlocked sector. New levels unlock sequentially as you complete earlier ones.
- Level Selection shows five cobalt-metallic sector cards with distinct crystal artwork, difficulty, lock/completion status, and best score. Its expedition panel tracks the highest unlocked and current levels, completed sectors, total score, moves, and bonus moves. The Home screen includes a direct Achievements shortcut; locked cards explain which previous level to complete.
- Scoreboard and Statistics track live level/run scores, personal bests per sector, games started, total successful moves, bonus moves, completed levels, and exact column matches. Statistics and achievement unlocks persist in browser local storage; incomplete attempts contribute valid score/move statistics but do not count as completed levels or update best scores/unlocks. **Reset Progress** asks for confirmation and clears progression, statistics, and badges without changing audio or animation preferences. Corrupted save data safely returns to normalized progression; legacy unlock records are migrated.
- Select a bead with a tap/click or Q/E. LEFT and RIGHT slide it within its rail; drag it along its column rail or use PUSH to toggle its active/resting position.
- The first Level 1 expedition opens a ten-step interactive lesson. It pauses the mine, spotlights the relevant controls and HUD, and never changes bead positions. Next, Back, Skip, and replay are available; lesson completion is saved in browser storage, and **Replay Tutorial** is available from the home screen and pause menu.
- **HINT** offers a contextual clue generated from current column sums, targets, bead values, and magnetic status. It highlights the relevant column and never moves a bead or spends a gameplay move. The first hint per level is free; later hints ask for confirmation before deducting up to 25 points, capped at the score available. Make a valid move to reveal a fresh clue.
- FORWARD and BACK select the next and previous rows in the selected column without spending a move. Valid bead slides and PUSH actions consume moves; controls disable at unavailable boundaries and invalid positions are rejected without spending one.
- Starting move budgets are configured per level (12, 17, 20, 23, and 26). The HUD tracks starting moves, remaining moves, and successful bead movements used; refunds do not reduce the used count.
- The first unmatched-to-matched transition for each column refunds that level's configured bonus (3, 3, 4, 4, or 5 moves), up to that level's maximum. A column cannot refund again during the same attempt, even if it is later unbalanced and rematched.
- Magnetic ore is inactive in Levels 1–2 and becomes progressively more frequent and intense in Levels 3–5. Each tremor is announced before a brief input lock; it never moves beads or changes sums or moves. Pausing suspends the tremor timer, and restarting or ending a level clears it.
- PAUSE freezes the board and tremor timer. Resume continues in place. The pause-menu RESTART LEVEL asks for confirmation; the gameplay RESTART button and R shortcut restart immediately. The pause menu also opens the field guide and settings without resuming the game.
- Settings control original generated mine music, sound effects, master volume, and animation effects. Music starts with gameplay, loops as a soft electronic exploration theme, ducks while paused, and fades out on Home or Victory. These preferences are saved and applied immediately; the master volume affects both music and sound effects.
- Audio is synthesized locally with the Web Audio API, so the game needs no external sound files or copyrighted music. Bead selection and movement, exact matches and refunds, invalid moves, magnetic tremors, level/final victory, game over, and interface clicks have separate restrained cues. Audio begins after player interaction, respects browser autoplay restrictions, and pauses while the page is hidden.
- The gameplay HUD keeps level identity, targets/current sums, move budget, bonus moves, score, and matched-column progress visible above the board. A shared, prioritized notification toast reports exact matches, bonus moves, unlocks, achievements, tremor warnings, level completion, invalid moves, and game over. The Canvas board uses a layered cobalt-alloy frame, polished beads, metal rails, selected/matched highlights, and short-lived match/refund particles. Mine crystals, ore reflections, dust, tremor waves, and level-arrival transitions are drawn behind or around the playable board; the Animation Effects setting disables decorative motion. Mobile rendering reduces particle counts and glow work.
- The layout adapts through desktop, tablet, and phone widths. On smaller screens the HUD and gameplay controls reflow, touch targets remain easy to tap, and scrollable dialogs stay reachable. The canvas uses device-pixel-ratio-aware resizing; resizing cancels an in-progress drag safely and recalculates visual coordinates without changing bead positions, moves, or score. Canvas and interface motion also respect the operating system's reduced-motion preference.
- Balance every column to its displayed target, then use CHECK GOAL. A completed level shows its score, moves used and remaining, and bonus moves earned, then automatically descends to the next sector after a short transition. Level 5 ends with the Cobalt Abacus Master screen and expedition totals.
- The final move and bonus totals count successful bead moves and actual refunds across the whole expedition, including actions before a level restart. Restarting restores that level's budget and attempt counters; Play Again starts a fresh expedition and resets the totals.
- A column that becomes matched earns 100 points once per level per expedition. Completing a level awards 250 points plus 25 efficiency points for every move remaining above five; completing all five levels in one expedition adds a 1,000-point finale bonus. Scores are guarded against duplicate column and completion rewards.
- Eight collectible achievements recognize the first valid move, first exact match, efficient completion, and progression through all five sectors. Unlocks display a one-time animated badge notification and are listed with their conditions on the Statistics screen.
- The How to Play field guide includes the eight-step walkthrough, control key, rules, and all five level briefs. Progress and sound/music/animation preferences are saved in the browser.
- The in-game quick-controls strip repeats the keys; keyboard and button actions briefly highlight their matching control.

## Controls

- **Keyboard:** LEFT/RIGHT slide the selected bead along its rail; UP/DOWN select rows; Q/E select the previous/next bead; Space toggles the selected bead; Enter checks the goal or resumes while paused; Escape pauses/resumes; R restarts the active level. Gameplay shortcuts do not activate while typing in menu fields.
- **Mouse and touch:** Click or tap a bead to select it. Drag horizontally to slide it along its rail, or drag between the active/resting lanes to change its state.
- **On-screen controls:** LEFT, RIGHT, PUSH, FORWARD, BACK, CHECK GOAL, HINT, RESTART, and PAUSE/RESUME are available during gameplay.

## Project Structure

```text
G1573-Cobalt-Abacus/
├── .gitignore
├── README.md
├── index.html
├── style.css
├── assets/
│   ├── images/
│   │   └── README.txt
│   └── sounds/
│       └── README.txt
└── js/
    ├── audio.js
    ├── controls.js
    ├── game.js
    ├── levels.js
    ├── main.js
    └── ui.js
```

### Module Responsibilities

- `index.html`, `style.css` — accessible screens, responsive layout, and cobalt mine theme.
- `js/main.js` — application wiring and screen launch.
- `js/game.js` — layered Canvas mine/abacus renderer, metallic board and bead effects, unique per-bead position/movement state, configurable scoring, pause/resume, magnetic tremors, and level progression. A single animation loop pauses when the game is paused or hidden and settles to one frame when animations are disabled; `ResizeObserver` keeps the canvas sized without a duplicate window resize handler.
- `js/levels.js` — five independent level configurations.
- `js/controls.js` — shared keyboard, pointer, and touch-friendly button actions with repeat protection and input feedback.
- `js/ui.js` — navigation, live scoreboard and column progress, validated saved progression/statistics, level selection, prioritized gameplay notifications, and Statistics UI.
- `js/audio.js` — original synthesized ambient music, named gameplay sound effects, browser audio lifecycle, and shared master-volume gain. Ambient note scheduling resumes when the page becomes visible again.
- `assets/images/`, `assets/sounds/` — reserved for future authored game assets.

## Credits and Licensing

No third-party image, sound, font, or runtime assets are included. The mine and abacus visuals are drawn with project CSS and Canvas code; music and sound effects are synthesized locally with the Web Audio API. The asset folders contain notes for future project-authored assets.
