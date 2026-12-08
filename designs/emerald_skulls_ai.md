# Emerald Skulls AI and interface

The room's **Add Bot** control uses `EmeraldSkullsGame.bot_move`, backed by
`game/emerald_skulls_ai.py`. No model download, API key or extra dependency is required.

## Decision policy

- The strategy accepts `get_public_view` output only. It never reads the match
  seed or advances the game's RNG, and thinking does not mutate the state.
- All legal placement combinations are enumerated by ordinary/wild face counts,
  respecting the current floor, eye capacity and gem capacity.
- Each candidate receives 64 simulated continuations with common random numbers.
  Buying subtracts the purchase cost; reroll decisions account for the added die,
  saved cubes and the two-nose-pick limit. Payouts are capped by the remaining pot.
- Terminal outcomes reuse the game's authoritative payout and bet predicates.
  Cubes have a diminishing estimated future value. They are retained as a payout
  tiebreaker when the pot is exhausted.
- Betting uses 256 simulations, estimates the payout for the next slot, and
  accounts for existing stacks, card order and the pot remaining after tumbler
  payments. A bot keeps its marker when none of the simulated outcomes can pay.
- The rollout policy is a heuristic, with a 36-step safety bound. This is an
  approximate Monte Carlo player, not an exhaustive optimal solver or a model of
  an individual human's habits.

Before every roll, both human and bot tumblers wait until each gambler has used
both markers or explicitly submitted `pass_bet`. There is no betting timeout.
Passing preserves unused markers and existing bets; continuing, spending a cube,
or picking the nose opens a fresh betting window for remaining markers. Bots
explicitly pass when no available bet can pay, so all-bot games keep moving.
Human actions invalidate pending bot decisions through the existing room
state-version check. Review and rematch confirmation rules remain in effect.

## Interface

The game uses the outer Game panel directly, with a single 翡翠骰骨 heading.
The desktop table shows the skull and bets alongside each other. Narrow screens
offer **Skull & Dice / Bets** views, selected for the current decision. The Bets
view includes a compact board/hand preview and an explicit 不下注 / 不再下注
button. All eight bet names retain English below their Chinese names. Players
collapse into a resource summary on mobile without hiding the current decision.
Results and payout choices appear above the board, and the log is collapsible.
Each gambler can use both markers before one roll, but may bet only once on each
side of a standard card per turn. The authoritative available-bet list excludes
already chosen sides, including after betting reopens, so bots follow the same
restriction. Bet awards and jackpot choices reuse the cards' bilingual names;
result conditions explicitly distinguish card titles from out names.
Dice use pip symbols, and bets/resources include emoji and short descriptions.
Desktop hover and keyboard focus show tips; touch tips replace the previous tip
and disappear after three seconds. Help contains the full rules. Explain blocks
game actions and supports disabled controls; dialogs support Esc and keep focus.

## Hint advice (2026-12-08)

`static/games/emerald_skulls_hints.js` adds a read-only advisor using the viewer's
public state only. The Hint button sits immediately left of the Help question
mark. Its modal lists the top three choices with priorities and concrete reasons;
other legal choices are expandable. State updates refresh an open modal, pending
actions show a wait message, and switching games or clearing state closes it.

Changed files: `static/games/emerald_skulls_hints.js`,
`static/games/emerald_skulls.js`, `static/games/emerald_skulls.html`,
`static/games/emerald_skulls.css`, `static/game_assets.js`, `static/index.html`,
`tests/emerald_skulls_hints.cjs`, `tests/emerald_skulls.browser.cjs`,
`designs/task93.md` and this existing AI/interface document. Other games' local
changes are preserved. New script, markup and CSS versions are registered in the
lazy asset manifest, with a matching homepage manifest version bump.

- Placement advice enumerates face-count combinations within the floor and
  capacities, including deliberate partial placement and skull wilds. It names
  the dice by their current tray positions, not hidden or future rolls.
- Action and purchase ranking uses 40 seeded rollouts with a 24-step cap.
  Costs are subtracted for purchases; payouts are capped by the pot; saved cubes
  receive diminishing estimated future value. Nose picks retain the current
  floor, remove an ordinary nose die, and respect the two-pick limit. Cube rerolls
  add a supply die only below the seven-die limit.
- Betting uses 160 seeded rollouts of a heuristic tumbler, observes available
  sides and stack positions, and discounts payments by tumbler and prior winning
  marker payouts in card/side order. Reserving a marker has a heuristic value of
  0.35, so negligible current returns can rank below passing. Later new bets and
  individual human decisions are not modeled; no future RNG state is accessed.
- The single-next-roll chance of no legal placement is calculated from open
  levels, the placement floor and hand size. It explicitly excludes subsequent
  rescue actions. Monte Carlo scores include cube value and are not guaranteed
  gears or exact optimal-play expectations.
- All five endings, three jackpots and eight bet predicates are cross-checked
  against the Python implementation. This client advisor does not change the
  existing Python bot, authoritative actions, scoring or save format.

Validation: `node tests/emerald_skulls_hints.cjs` covers deterministic read-only
output, legal and available actions, affordability, placement capacities and
wilds, same-side exclusions after reopening, both rescues and limits, exact
single-roll risk, low-pot payouts, waiting, pending, spectators and review/rematch.
The existing `tests/emerald_skulls.browser.cjs` checks Hint at 320, 390, 1024 and
1440px across 44 state updates, plus expanded alternatives, real touch opening,
no emitted actions, focus, Esc, Explain-to-Hint and game switching. Four-width
screenshots in `tmp/emerald-skulls-ui/hint-*.png` were visually inspected without
overflow or overlap. All existing 140 phase/width checks and live Socket.IO
regressions pass. JS syntax and stub initialization pass. Frontend style/Help
contracts report 16 checks, two skipped under their existing conditions.
`git diff --check` passes. This change meets the affected DEV_GUIDE layout and
interaction requirements; no full legacy-game compliance audit, physical-device
test, Safari/Firefox test or whole-repository logic suite was performed.

## Validation

```sh
python3 -m unittest tests.test_emerald_skulls_game tests.test_emerald_skulls_ai tests.test_frontend_style_assets
python3 -m uvicorn app:app --host 127.0.0.1 --port 8765
node tests/emerald_skulls.browser.cjs
```

The browser script accepts `PLAYWRIGHT_MODULE`, `ROOM_TEST_URL`, `PYTHON` and
`BROWSER_CHANNEL`. It checks 77 combinations of 11 game states and viewport
widths 320, 360, 390, 393, 768, 1024 and 1440, plus expanded player lists. Checks
cover bilingual names, seven dice, long names, six players, explicit passing,
reopened betting, touch scrolling without accidental bets, game-title/theme
cleanup, dice selection, Help/Explain, keyboard dismissal, tabs, tips and logs.
It also creates a temporary Socket.IO room with two humans and a bot tumbler:
waiting beyond the former 4.5-second deadline does not advance the game, passing
survives reconnection, one placed marker still waits for a second decision, and
the bot rolls only after both humans finish. Screenshots are written under
`tmp/emerald-skulls-ui/`.

The explicit-betting update passes 31 game/AI tests and two style-asset tests,
including complete two- and six-bot games. JavaScript syntax checks and
`git diff --check` also pass. Browser coverage uses desktop Chrome and emulated
mobile touch, not physical iOS/Android devices or Safari/Firefox. The separate
generic `tests/game_assets.browser.cjs` passes create/start/reload and game
switching, but its Cabo retry scenario is blocked by the Room Controls header
covering the Retry button; that unrelated shared-UI issue is not changed here.

The initial AI implementation passed 26 Python tests, complete two- and six-bot games, and
a live room check with a human and two bots. In a 12-seed, alternating-seat
two-player comparison against the previous bot, the new policy won 12 games.
Both policies were allowed to place their bets before each roll. This small,
deterministic comparison is a regression check, not a general win-rate estimate.
