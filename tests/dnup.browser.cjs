const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8793';
const output = 'build/dnup-ui';
fs.mkdirSync(output, { recursive: true });

const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from game.dnup import DnupGame, CARDS


def pick(value, used, count=1):
    out = []
    for card in CARDS:
        if len(out) == count:
            break
        if value in card["values"] and card["id"] not in used:
            used.add(card["id"])
            out.append({"id": card["id"], "value": value})
    if len(out) != count:
        raise AssertionError("not enough cards showing " + str(value))
    return out


def make(names, bots):
    players = [{"player_id": "p" + str(index), "name": name, "seat": index, "is_bot": bot}
               for index, (name, bot) in enumerate(zip(names, bots))]
    return DnupGame.init_game({"seed": "ui"}, players)


def summary_players(state):
    return [{"player_id": pid, "name": state["player_meta"][pid].get("name", pid),
             "tokens": state["players"][pid]["tokens"],
             "finish_rank": state["players"][pid]["finish_rank"],
             "hand_count": len(state["players"][pid]["hand"])}
            for pid in state["turn_order"]]


views = {}
used = set()
names = ["Calvin", "Robin", "名字很长的玩家用于检查手机界面"]
state = make(names, [False, True, True])
state["current_turn"] = "p0"
state["table"] = {}
state["discard"] = []
for player in state["players"].values():
    player["hand"] = []
state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(1, used, 2)}
state["table"]["p2:1"] = {"owner": "p2", "area": 1, "cards": pick(8, used, 3)}
state["players"]["p0"]["hand"] = (pick(7, used, 2) + pick(10, used, 1) + pick(8, used, 1)
                                  + pick(3, used, 1) + pick(5, used, 1) + pick(2, used, 1))
state["players"]["p1"]["hand"] = pick(4, used, 3) + pick(2, used, 2)
state["players"]["p2"]["hand"] = pick(9, used, 4) + pick(6, used, 2)
state["players"]["p0"]["tokens"] = 2
state["players"]["p1"]["tokens"] = 1
views["my_turn"] = DnupGame.get_public_view(state, "p0")
state["current_turn"] = "p1"
views["waiting"] = DnupGame.get_public_view(state, "p0")
views["spectator"] = DnupGame.get_public_view(state, "visitor")

summary = copy.deepcopy(state)
summary["current_turn"] = None
summary["phase"] = "round_summary"
summary["round_awards_log"] = [{"player_id": "p0", "rank": 1, "tokens": 2},
                               {"player_id": "p1", "rank": 2, "tokens": 1}]
summary["players"]["p0"].update(tokens=4, finished=True, finish_rank=1, hand=[])
summary["players"]["p1"].update(tokens=2, finished=True, finish_rank=2, hand=[])
round_one = {"round_number": 1, "starter": "p0", "awards": summary["round_awards_log"],
             "players": summary_players(summary), "game_over": False}
summary["round_summary"] = round_one
summary["score_history"] = [round_one]
summary["next_round_ready"] = ["p1"]
views["round_summary"] = DnupGame.get_public_view(summary, "p0")

over = copy.deepcopy(summary)
over["phase"] = "game_over"
over["game_over"] = True
over["winner_ids"] = ["p0"]
over["confirm_ready"] = []
over["rematch_ready"] = []
round_two = {"round_number": 2, "starter": "p1",
             "awards": [{"player_id": "p0", "rank": 1, "tokens": 2}],
             "players": summary_players(over), "game_over": True}
over["score_history"] = [round_one, round_two]
over["round_summary"] = round_two
views["game_over"] = DnupGame.get_public_view(over, "p0")

used2 = set()
two = make(["Calvin", "Robin"], [False, True])
two["current_turn"] = "p0"
two["current_area"] = 2
two["table"] = {}
two["discard"] = []
for player in two["players"].values():
    player["hand"] = []
two["players"]["p0"]["hand"] = pick(7, used2, 2) + pick(8, used2, 1) + pick(2, used2, 1) + pick(5, used2, 1)
two["players"]["p1"]["hand"] = pick(4, used2, 3) + pick(9, used2, 2)
two["table"]["p0:1"] = {"owner": "p0", "area": 1, "cards": pick(4, used2, 2)}
two["table"]["p0:2"] = {"owner": "p0", "area": 2, "cards": pick(6, used2, 1)}
two["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(9, used2, 3)}
two["players"]["p0"]["tokens"] = 1
views["two_player"] = DnupGame.get_public_view(two, "p0")

used3 = set()
long_state = make(names, [False, True, True])
long_state["current_turn"] = "p0"
long_state["table"] = {}
long_state["discard"] = []
for player in long_state["players"].values():
    player["hand"] = []
long_state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(3, used3, 6)}
long_state["table"]["p2:1"] = {"owner": "p2", "area": 1, "cards": pick(8, used3, 2)}
long_state["players"]["p0"]["hand"] = pick(5, used3, 2) + pick(7, used3, 2) + pick(10, used3, 1)
long_state["players"]["p1"]["hand"] = pick(2, used3, 3)
long_state["players"]["p2"]["hand"] = pick(9, used3, 4)
views["long_set"] = DnupGame.get_public_view(long_state, "p0")

used4 = set()
choice = make(names, [False, True, True])
choice["current_turn"] = "p0"
choice["table"] = {}
choice["discard"] = []
for player in choice["players"].values():
    player["hand"] = []
choice["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(6, used4, 2)}
choice["table"]["p2:1"] = {"owner": "p2", "area": 1, "cards": pick(2, used4, 1)}
choice["players"]["p0"]["hand"] = pick(4, used4, 1) + pick(6, used4, 2) + pick(9, used4, 1)
choice["players"]["p1"]["hand"] = pick(3, used4, 3)
choice["players"]["p2"]["hand"] = pick(10, used4, 2)
views["two_addable"] = DnupGame.get_public_view(choice, "p0")
assert [entry["card"] for entry in views["two_addable"]["legal_adds"]] == \
    [card["id"] for card in views["two_addable"]["your_hand"][1:3]], "two cards must fit the set"

views["opening"] = DnupGame.get_public_view(make(names, [False, True, True]), "p0")
five = make(["Calvin", "VeryLongUnbrokenPlayerNameToCheckOverflow", "名字很长的玩家用于检查手机界面",
             "Robin", "Sam"], [False, True, True, True, True])
five["current_turn"] = "p0"
views["five_players"] = DnupGame.get_public_view(five, "p0")
print(json.dumps(views))
`], { encoding: 'utf8' }));

async function render(page, key) {
    await page.evaluate(view => {
        window.dnupTestActions = [];
        clearDnupState();
        renderDnupGameState({ room_id: roomId, game_type: 'dnup', view });
    }, views[key]);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function checkLayout(page, label) {
    const result = await page.evaluate(() => {
        const problems = [];
        const visible = element => {
            if (element.closest('details:not([open])')) return false;
            const bounds = element.getBoundingClientRect();
            return bounds.width > 0 && bounds.height > 0 && getComputedStyle(element).visibility !== 'hidden';
        };
        const describe = element => element.id || (element.className + ': ' + element.textContent.slice(0, 35));
        const checkChildren = (parent, children, allowOverlap) => {
            const container = parent.getBoundingClientRect();
            const boxes = children.filter(visible).map(element => ({ element, bounds: element.getBoundingClientRect() }));
            for (const { element, bounds } of boxes) {
                if (bounds.left < container.left - 1 || bounds.right > container.right + 1 || bounds.top < container.top - 1 || bounds.bottom > container.bottom + 1) {
                    problems.push('Escapes parent: ' + describe(element)
                        + ' child=' + [bounds.left, bounds.top, bounds.right, bounds.bottom].map(Math.round).join(',')
                        + ' parent=' + [container.left, container.top, container.right, container.bottom].map(Math.round).join(','));
                }
            }
            if (allowOverlap) return;
            boxes.forEach((first, index) => {
                for (const second of boxes.slice(index + 1)) {
                    if (Math.min(first.bounds.right, second.bounds.right) - Math.max(first.bounds.left, second.bounds.left) > 1
                        && Math.min(first.bounds.bottom, second.bounds.bottom) - Math.max(first.bounds.top, second.bounds.top) > 1) {
                        problems.push('Overlap: ' + describe(first.element) + ' / ' + describe(second.element));
                    }
                }
            });
        };
        const root = document.getElementById('dnupPanel');
        checkChildren(root, [...root.children].filter(element => !element.matches('.dnup-tooltip')));
        for (const parent of root.querySelectorAll('.dnup-status, .dnup-table, .dnup-area, .dnup-area-head, .dnup-hand-panel, .dnup-hand-head, .dnup-hand, .dnup-summary, .dnup-summary-actions, .dnup-log')) {
            checkChildren(parent, [...parent.children].filter(element => !element.matches('.dnup-mask')));
        }
        for (const parent of root.querySelectorAll('.dnup-area-set')) {
            checkChildren(parent, [...parent.children], true);
        }
        for (const element of root.querySelectorAll('.dnup-card *, .dnup-area-name, .dnup-area-tag, .dnup-area-hand, .dnup-tokens, .dnup-status-text, .dnup-round, .dnup-hint, .dnup-summary *, .dnup-hand-title, .dnup-hand-count')) {
            if (!visible(element)) continue;
            if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1) {
                problems.push('Clipped content: ' + describe(element)
                    + ' scroll=' + element.scrollWidth + 'x' + element.scrollHeight
                    + ' client=' + element.clientWidth + 'x' + element.clientHeight);
            }
            if (element.childElementCount === 0 && element.textContent.trim()) {
                const range = document.createRange();
                range.selectNodeContents(element);
                const bounds = element.getBoundingClientRect();
                for (const text of range.getClientRects()) {
                    if (text.left < bounds.left - 1 || text.right > bounds.right + 1 || text.top < bounds.top - 2 || text.bottom > bounds.bottom + 2) {
                        problems.push('Text outside element: ' + describe(element));
                    }
                }
            }
        }
        // Every stacked set must keep the other value of each card readable.
        root.querySelectorAll('.dnup-set').forEach((set) => {
            const cards = [...set.querySelectorAll('.dnup-card')];
            cards.forEach((card, index) => {
                const other = card.querySelector('.dnup-card-other');
                if (!other) {
                    problems.push('Missing other value on set card ' + index);
                    return;
                }
                const rect = other.getBoundingClientRect();
                cards.slice(index + 1).forEach((next, offset) => {
                    const box = next.getBoundingClientRect();
                    const overlapX = Math.min(rect.right, box.right) - Math.max(rect.left, box.left);
                    const overlapY = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
                    if (overlapX > 1 && overlapY > 1) {
                        problems.push('Other value covered on set card ' + index + ' by card ' + (index + offset + 1));
                    }
                });
            });
        });
        // A raised card and its "+" badge must stay clear of the buttons above the hand.
        const headParts = [...root.querySelectorAll('.dnup-hand-head button, .dnup-hand-head .dnup-hand-title')]
            .map(element => element.getBoundingClientRect());
        root.querySelectorAll('#dnupHand .dnup-card').forEach((card) => {
            const rect = card.getBoundingClientRect();
            const badge = card.classList.contains('is-addable');
            const box = { left: rect.left, right: rect.right + (badge ? 5 : 0), top: rect.top - (badge ? 6 : 0), bottom: rect.bottom };
            headParts.forEach((part) => {
                if (Math.min(box.right, part.right) - Math.max(box.left, part.left) > 1
                    && Math.min(box.bottom, part.bottom) - Math.max(box.top, part.top) > 1) {
                    problems.push('Hand card decoration overlaps the hand header: ' + card.dataset.id);
                }
            });
        });
        const header = root.closest('.game-panel').querySelector('.panel-header');
        checkChildren(header, [...header.children]);
        checkChildren(header.querySelector('.game-panel-title'), [...header.querySelector('.game-panel-title').children]);
        return {
            problems,
            viewport: innerWidth,
            pageWidth: document.documentElement.scrollWidth,
            pageHeight: document.documentElement.scrollHeight,
            height: root.getBoundingClientRect().height,
        };
    });
    assert(result.pageWidth <= result.viewport, label + ': horizontal page overflow ' + JSON.stringify(result));
    assert.deepEqual(result.problems, [], label + ': layout violations');
    return result;
}

async function tap(page, locator) {
    await locator.scrollIntoViewIfNeeded();
    const bounds = await locator.boundingBox();
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

(async () => {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
    const errors = [];
    const metrics = [];
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        await page.route('https://fonts.googleapis.com/**', route => route.abort());
        await page.goto(base);
        await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
        await page.evaluate(() => socket.emit('room:create', { name: 'dnup UI QA', game_type: 'dnup' }));
        await page.waitForFunction(() => currentGameType === 'dnup' && isGameAssetsLoaded('dnup'));
        await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
        await page.waitForFunction(() => currentRoomState.players.length === 2);
        await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: true }));
        await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
        await page.locator('#startBtn').click();
        await page.waitForFunction(() => lastGameStatePayload?.game_type === 'dnup');
        const identity = await page.evaluate(() => ({ roomId, playerId }));
        await page.reload();
        await page.waitForFunction(() => isGameAssetsLoaded('dnup') && lastGameStatePayload?.game_type === 'dnup');
        assert.deepEqual(await page.evaluate(() => ({ roomId, playerId })), identity);
        assert.equal(await page.locator('#dnupPanel').isVisible(), true);
        await page.evaluate(() => {
            currentRoomState.status = 'in_game';
            setRoomControlsCollapsed(true);
            window.dnupTestActions = [];
            sendAction = action => dnupTestActions.push(action);
        });

        for (const width of [320, 390, 1024, 1440]) {
            await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
            for (const state of ['opening', 'my_turn', 'waiting', 'spectator', 'round_summary', 'game_over', 'two_player', 'five_players', 'long_set', 'two_addable']) {
                await render(page, state);
                const result = await checkLayout(page, width + '/' + state);
                if (state === 'my_turn') {
                    metrics.push({ width, height: Math.round(result.height), pageHeight: result.pageHeight });
                    if (width < 600) assert(result.height < 850, width + ': mobile board is too tall (' + result.height + 'px)');
                    await page.locator('#dnupPanel').screenshot({ path: output + '/board-' + width + '.png' });
                }
                if (state === 'game_over') {
                    await page.locator('#dnupPanel').screenshot({ path: output + '/gameover-' + width + '.png' });
                }
                if (state === 'long_set') {
                    await page.locator('#dnupPanel').screenshot({ path: output + '/longset-' + width + '.png' });
                }
            }

            await render(page, 'my_turn');
            const hand = page.locator('#dnupHand .dnup-card');
            assert.equal(await hand.count(), views.my_turn.your_hand.length);
            assert.equal(await page.locator('#dnupSummary').isVisible(), false);
            await tap(page, hand.nth(0));
            await tap(page, hand.nth(1));
            assert.equal(await page.locator('#dnupHand .dnup-card.is-selected').count(), 2);
            assert.equal(await page.locator('#dnupPlayBtn').isEnabled(), true);
            assert.equal(await page.locator('#dnupPlayBtn').textContent(), 'Play 2×7');
            await checkLayout(page, width + '/selection');
            await page.locator('#dnupPlayBtn').click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{
                type: 'play',
                cards: [views.my_turn.your_hand[0].id, views.my_turn.your_hand[1].id],
            }]);

            await render(page, 'my_turn');
            await tap(page, hand.nth(2));
            assert.equal(await page.locator('#dnupPlayBtn').textContent(), 'Play 1×10');
            await tap(page, hand.nth(3));
            assert.equal(await page.locator('#dnupHand .dnup-card.is-selected').count(), 1, 'a different value replaces the selection');
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('#dnupHand .dnup-card.is-selected').count(), 0);

            await render(page, 'my_turn');
            await tap(page, hand.nth(0));
            assert.equal(await page.locator('#dnupHand .dnup-card.is-selected').count(), 1);
            await tap(page, page.locator('#dnupHint'));
            assert.equal(await page.locator('#dnupHand .dnup-card.is-selected').count(), 0, 'tapping blank space clears the selection');

            await render(page, 'my_turn');
            const addButton = page.locator('.dnup-mask [data-dnup-mask="add"]');
            const hintText = () => page.locator('#dnupHint').textContent();
            const selectedIds = () => page.locator('#dnupHand .dnup-card.is-selected')
                .evaluateAll(nodes => nodes.map(node => Number(node.dataset.id)));
            const addableIds = () => page.locator('#dnupHand .dnup-card.is-addable')
                .evaluateAll(nodes => nodes.map(node => Number(node.dataset.id)));
            const matchIds = views.my_turn.legal_adds
                .filter(entry => entry.target_player === 'p2' && entry.area === 1)
                .map(entry => entry.card);
            await tap(page, page.locator('.dnup-area.is-target').nth(1));
            assert.equal(await page.locator('.dnup-mask').count(), 1);
            assert.deepEqual(await addableIds(), matchIds, 'only matching hand cards are highlighted');
            assert.equal(await addButton.isEnabled(), false, 'Add needs a selected card');
            assert.equal(await hintText(), 'Select a card in your hand to add to this set.');
            await checkLayout(page, width + '/mask');
            await page.locator('.dnup-mask [data-dnup-mask="take"]').click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{ type: 'take', target_player: 'p2', area: 1 }]);

            await render(page, 'my_turn');
            await tap(page, page.locator('.dnup-area.is-target').nth(1));
            await tap(page, hand.nth(0));
            assert.deepEqual(await selectedIds(), [views.my_turn.your_hand[0].id]);
            assert.equal(await page.locator('.dnup-mask').count(), 1, 'the mask stays open while choosing a card');
            assert.equal(await addButton.isEnabled(), false, 'a card that does not match cannot be added');
            assert.equal(await hintText(), 'That card does not match this set.');
            await tap(page, hand.nth(3));
            assert.deepEqual(await selectedIds(), [views.my_turn.your_hand[3].id], 'the matching card replaces the selection');
            assert.equal(await addButton.isEnabled(), true);
            assert.equal(await addButton.getAttribute('data-card'), String(views.my_turn.your_hand[3].id));
            assert.equal(await hintText(), 'Add 1 gives this card to the set.');
            await checkLayout(page, width + '/mask-add');
            await page.locator('#dnupPanel').screenshot({ path: output + '/mask-add-' + width + '.png' });
            await addButton.click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{
                type: 'add',
                card: views.my_turn.your_hand[3].id,
                target_player: 'p2',
                area: 1,
            }]);

            await render(page, 'two_addable');
            const choiceHand = page.locator('#dnupHand .dnup-card');
            await tap(page, page.locator('.dnup-area.is-target').nth(0));
            assert.deepEqual(await addableIds(), [views.two_addable.your_hand[1].id, views.two_addable.your_hand[2].id]);
            for (const index of [1, 2]) {
                await render(page, 'two_addable');
                await tap(page, page.locator('.dnup-area.is-target').nth(0));
                await tap(page, choiceHand.nth(index));
                assert.deepEqual(await selectedIds(), [views.two_addable.your_hand[index].id]);
                await addButton.click();
                assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{
                    type: 'add',
                    card: views.two_addable.your_hand[index].id,
                    target_player: 'p1',
                    area: 1,
                }], 'Add sends the exact card that was selected');
            }

            await render(page, 'my_turn');
            await tap(page, page.locator('.dnup-area.is-target').nth(0));
            assert.equal(await addButton.isEnabled(), false, 'no matching card to add');
            assert.deepEqual(await addableIds(), [], 'nothing is highlighted when no card fits');
            assert.equal(await hintText(), 'No card in your hand matches this set. You can take the set instead.');
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('.dnup-mask').count(), 0);

            await render(page, 'my_turn');
            await page.locator('#dnupRotateBtn').click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{ type: 'rotate' }]);

            await render(page, 'waiting');
            assert.equal(await page.locator('#dnupPlayBtn').isDisabled(), true);
            assert.equal(await page.locator('#dnupRotateBtn').isDisabled(), true);
            assert.equal(await page.locator('.dnup-area.is-target').count(), 0);

            await render(page, 'round_summary');
            assert.equal(await page.locator('#dnupSummary').isVisible(), true);
            await page.locator('#dnupSummary button').first().click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{ type: 'next_round' }]);

            await render(page, 'game_over');
            assert.equal(await page.locator('#dnupSummary').isVisible(), true);
            await page.locator('#dnupSummary button').first().click();
            assert.deepEqual(await page.evaluate(() => dnupTestActions.splice(0)), [{ type: 'confirm_results' }]);

            await render(page, 'my_turn');
            const helpDialog = page.locator('.obg-help-dialog[data-obg-help-game="dnup"]');
            await page.locator('#dnupHelpBtn').click();
            assert.equal(await helpDialog.isVisible(), true);
            assert.equal(await helpDialog.evaluate(element => {
                const rect = element.getBoundingClientRect();
                return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
            }), true);
            await page.keyboard.press('Escape');
            assert.equal(await helpDialog.isVisible(), false);

            await page.locator('#dnupExplainBtn').click();
            assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), true);
            await tap(page, page.locator('#dnupRoundInfo'));
            assert.equal(await page.locator('.obg-explain-dialog').isVisible(), true);
            assert.equal(await page.evaluate(() => dnupTestActions.length), 0);
            await page.keyboard.press('Escape');
            assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), false);
        }

        assert.deepEqual(errors, [], 'page errors');
        console.log('dnup UI checks passed ' + JSON.stringify(metrics));
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
