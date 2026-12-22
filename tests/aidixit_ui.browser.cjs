const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8188';
const output = 'tmp/aidixit-ui-qa';
const WIDTHS = [[320, 844], [390, 844], [1024, 900], [1440, 950]];

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function auditLayout(page, width, label) {
  return page.evaluate(({ width, label }) => {
    const panel = document.getElementById('aidixitPanel');
    const clipped = [];
    panel.querySelectorAll('*').forEach(node => {
      if (!node.getClientRects().length) return;
      const style = getComputedStyle(node);
      if (style.overflow !== 'visible' || style.display === 'none') return;
      if (node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 0) {
        clipped.push(`${node.className || node.tagName} ${node.scrollWidth}>${node.clientWidth}`);
      }
    });
    const cards = Array.from(panel.querySelectorAll('.aidixit-card')).map(node => {
      const box = node.getBoundingClientRect();
      return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, w: box.width, h: box.height };
    });
    let overlaps = 0;
    for (let i = 0; i < cards.length; i += 1) {
      for (let j = i + 1; j < cards.length; j += 1) {
        const a = cards[i];
        const b = cards[j];
        if (a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1) overlaps += 1;
      }
    }
    const rect = selector => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom, right: box.right };
    };
    const style = selector => {
      const node = document.querySelector(selector);
      return node ? { whiteSpace: getComputedStyle(node).whiteSpace, flexWrap: getComputedStyle(node).flexWrap } : null;
    };
    return {
      label,
      width,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      panelOverflow: panel.scrollWidth > panel.clientWidth + 1,
      bodyOverflow: document.body.scrollWidth > window.innerWidth + 1,
      clipped,
      overlaps,
      cardCount: cards.length,
      smallestCard: cards.length ? Math.round(Math.min(...cards.map(c => c.w))) : 0,
      title: document.querySelector('.game-panel-title h2').textContent,
      headerActions: rect('#aidixitHeaderActions'),
      headerActionsVisible: getComputedStyle(document.getElementById('aidixitHeaderActions')).display !== 'none',
      help: rect('#aidixitHelpBtn'),
      explain: rect('#aidixitExplainBtn'),
      reconnect: rect('#gameReconnectBtn'),
      reconnectStyle: style('#gameReconnectBtn'),
      helpStyle: style('#aidixitHelpBtn'),
      explainStyle: style('#aidixitExplainBtn'),
      prompt: rect('#aidixitPromptBox'),
      scores: rect('#aidixitPlayers'),
      hand: rect('#aidixitHand'),
      meta: rect('.aidixit-meta'),
      handBottom: rect('#aidixitHand') ? rect('#aidixitHand').bottom : 0,
      poolTop: rect('#aidixitPoolBlock') ? rect('#aidixitPoolBlock').y : 0,
      handBlockTop: rect('#aidixitHandBlock') ? rect('#aidixitHandBlock').y : 0,
      handHidden: !document.getElementById('aidixitHand').getClientRects().length,
      poolNote: (document.getElementById('aidixitPoolNote')?.textContent || '').trim(),
      voteTags: Array.from(document.querySelectorAll('#aidixitPlayers .aidixit-seat-vote'))
        .map(node => ({ done: node.classList.contains('is-done'), text: node.textContent.trim() })),
      myName: (() => {
        const me = lastGameStatePayload?.view?.you;
        const player = (lastGameStatePayload?.view?.players || []).find(item => item.player_id === me);
        return player ? player.name : '';
      })(),
      stage: rect('#aidixitStage'),
      rootBottom: Math.round(document.getElementById('aidixitRoot').getBoundingClientRect().bottom),
      viewport: window.innerHeight,
      docHeight: document.documentElement.scrollHeight,
    };
  }, { width, label });
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    // The Google Fonts request is aborted on purpose to keep the run offline.
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  fs.mkdirSync(output, { recursive: true });

  try {
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate(() => socket.emit('room:create', { name: 'AI Dixit UI QA', game_type: 'aidixit', config: {} }));
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'aidixit');
    await page.waitForFunction(() => isGameAssetsLoaded('aidixit'));
    await page.evaluate(() => setRoomControlsCollapsed(false));

    for (let i = 0; i < 3; i += 1) {
      await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
      await page.waitForFunction(count => currentRoomState.players.length === count, 2 + i);
    }
    await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: true }));
    await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => lastGameStatePayload?.game_type === 'aidixit' && lastGameStatePayload.view?.hand?.length);
    await page.locator('#aidixitPanel').waitFor({ state: 'visible' });

    // --- Header, Help and Explain -------------------------------------
    assert.equal(await page.locator('#aidixitHeaderActions').isVisible(), true, 'header actions hidden');
    assert.equal(await page.locator('.game-panel-title h2').textContent(), '🖼️ AI 画物语');
    await page.locator('#aidixitHelpBtn').click();
    await page.locator('dialog.obg-help-dialog[open]').waitFor();
    const tabCount = await page.locator('dialog.obg-help-dialog .obg-help-tab').count();
    assert(tabCount >= 4, `Help needs section tabs, saw ${tabCount}`);
    await page.screenshot({ path: `${output}/help-1440px.png` });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog.obg-help-dialog').evaluate(node => node.open), false, 'Esc did not close Help');

    await page.locator('#aidixitExplainBtn').click();
    assert.equal(await page.locator('#aidixitExplainBtn').getAttribute('aria-pressed'), 'true');
    const explained = await page.locator('#aidixitPanel .obg-has-explanation').count();
    assert(explained > 5, `Explain mode highlighted only ${explained} nodes`);
    await page.screenshot({ path: `${output}/explain-1440px.png` });
    await page.locator('#aidixitPromptBox').click();
    await page.locator('dialog.obg-explain-dialog[open]').waitFor();
    assert.equal(await page.locator('#aidixitExplainBtn').getAttribute('aria-pressed'), 'false', 'Explain did not auto exit');
    await page.keyboard.press('Escape');

    // --- In-place confirmation ----------------------------------------
    const mockStory = await page.evaluate(() => {
      const mock = JSON.parse(JSON.stringify(lastGameStatePayload));
      mock.view.phase = 'story';
      mock.view.clue = null;
      mock.view.game_over = false;
      mock.view.storyteller_id = mock.view.you;
      mock.view.storyteller_name = mock.view.players[0].name;
      mock.view.submitted = false;
      mock.view.voted = false;
      mock.events = [];
      renderAidixitGameState(mock);
      return mock.view.you;
    });
    assert.ok(mockStory);
    assert.equal(await page.locator('#aidixitComposer').isVisible(), true, 'clue composer hidden for storyteller');
    await page.locator('#aidixitHand .aidixit-card').first().click();
    const overlay = page.locator('#aidixitHand .aidixit-card-overlay');
    assert.equal(await overlay.count(), 1, 'no in-place confirmation overlay');
    assert.equal(await overlay.locator('.is-primary').isDisabled(), true, 'confirm enabled without a clue');
    assert.equal(await overlay.locator('.aidixit-overlay-hint').isVisible(), true, 'missing clue hint');
    await page.locator('#aidixitClueInput').fill('a lonely lighthouse');
    assert.equal(await overlay.locator('.is-primary').isDisabled(), false, 'confirm still disabled after typing');
    await page.screenshot({ path: `${output}/confirm-story-1440px.png` });
    await overlay.locator('.is-ghost').click();
    assert.equal(await page.locator('#aidixitHand .aidixit-card-overlay').count(), 0, 'Cancel left the overlay');

    // Deselect by tapping empty space instead of a Clear Selection button.
    await page.locator('#aidixitHand .aidixit-card').first().click();
    assert.equal(await page.locator('.aidixit-card-overlay').count(), 1);
    await page.locator('#aidixitRoot').click({ position: { x: 3, y: 3 } });
    assert.equal(await page.locator('.aidixit-card-overlay').count(), 0, 'empty space did not clear the selection');
    await page.locator('#aidixitHand .aidixit-card').first().click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.aidixit-card-overlay').count(), 0, 'Esc did not clear the selection');

    // The confirmation shade must stay usable on the narrowest phones.
    for (const [width, height] of [[320, 844], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await page.locator('#aidixitHand .aidixit-card').first().click();
      const shade = page.locator('#aidixitHand .aidixit-card-overlay');
      const box = await shade.evaluate(node => {
        const card = node.closest('.aidixit-card').getBoundingClientRect();
        const shadeBox = node.getBoundingClientRect();
        const buttons = Array.from(node.querySelectorAll('button')).map(button => {
          const b = button.getBoundingClientRect();
          return { text: button.textContent, w: Math.round(b.width), h: Math.round(b.height), fits: b.right <= shadeBox.right + 1 && b.bottom <= shadeBox.bottom + 1 };
        });
        return {
          cardWidth: Math.round(card.width),
          shadeFits: shadeBox.right <= card.right + 1 && shadeBox.bottom <= card.bottom + 1,
          shadeScroll: node.scrollHeight > node.clientHeight + 1,
          buttons,
        };
      });
      assert.equal(box.shadeFits, true, `confirmation shade spills outside the card at ${width}px`);
      assert.equal(box.shadeScroll, false, `confirmation shade content overflows at ${width}px`);
      box.buttons.forEach(button => {
        assert(button.w >= 60 && button.h >= 28, `${button.text} touch target is ${button.w}x${button.h} at ${width}px`);
        assert.equal(button.fits, true, `${button.text} escapes the shade at ${width}px`);
      });
      await page.screenshot({ path: `${output}/confirm-story-${width}px.png` });
      await page.locator('#aidixitRoot').click({ position: { x: 3, y: 3 } });
      await page.setViewportSize({ width: 1440, height: 950 });
      await settle(page);
    }

    // --- Typing a clue must not zoom or reflow the board ---------------
    await page.evaluate(() => {
      const mock = JSON.parse(JSON.stringify(lastGameStatePayload));
      mock.view.phase = 'story';
      mock.view.clue = null;
      mock.view.game_over = false;
      mock.view.storyteller_id = mock.view.you;
      mock.view.storyteller_name = mock.view.players[0].name;
      mock.view.submitted = false;
      mock.view.voted = false;
      mock.view.last_result = null;
      mock.events = [];
      renderAidixitGameState(mock);
    });
    for (const [width, height] of [[320, 844], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      // iOS Safari zooms the page when a focused field renders below 16px.
      const fontSize = await page.locator('#aidixitClueInput').evaluate(node => parseFloat(getComputedStyle(node).fontSize));
      assert(fontSize >= 16, `clue field renders at ${fontSize}px, iOS would zoom at ${width}px`);

      const before = await page.locator('#aidixitHand .aidixit-card').first()
        .evaluate(node => Math.round(node.getBoundingClientRect().width));
      await page.locator('#aidixitClueInput').focus();
      // The on-screen keyboard shrinks the visual viewport without touching the width.
      await page.setViewportSize({ width, height: Math.round(height * 0.55) });
      await settle(page);
      const whileTyping = await page.locator('#aidixitHand .aidixit-card').first()
        .evaluate(node => Math.round(node.getBoundingClientRect().width));
      assert.equal(whileTyping, before, `board reflowed while typing at ${width}px`);
      await page.locator('#aidixitClueInput').evaluate(node => node.blur());
      await page.setViewportSize({ width, height });
      await settle(page);
      const after = await page.locator('#aidixitHand .aidixit-card').first()
        .evaluate(node => Math.round(node.getBoundingClientRect().width));
      assert.equal(after, before, `board did not return to its size after typing at ${width}px`);
    }
    await page.setViewportSize({ width: 1440, height: 950 });
    await settle(page);

    // --- Zoom ----------------------------------------------------------
    await page.locator('#aidixitHand .aidixit-zoom-btn').first().click();
    assert.equal(await page.locator('#aidixitZoomModal').isVisible(), true, 'zoom modal did not open');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#aidixitZoomModal').isVisible(), false, 'Esc did not close the zoom modal');

    // --- Every phase at every width -----------------------------------
    const phases = await page.evaluate(() => {
      const base = JSON.parse(JSON.stringify(lastGameStatePayload));
      const players = base.view.players;
      const hand = base.view.hand;
      const guesser = players[1].player_id;
      const build = patch => {
        const mock = JSON.parse(JSON.stringify(base));
        Object.assign(mock.view, patch);
        mock.events = [];
        return mock;
      };
      const pool = hand.slice(0, 4).map(card => ({ card_id: card.card_id, image_url: card.image_url }));
      const votesByCard = {};
      votesByCard[pool[1].card_id] = [
        { player_id: players[0].player_id, name: players[0].name, color: players[0].color },
        { player_id: players[1].player_id, name: players[1].name, color: players[1].color },
      ];
      votesByCard[pool[2].card_id] = [
        { player_id: players[3].player_id, name: players[3].name, color: players[3].color },
      ];
      return {
        story: build({ phase: 'story', clue: null, game_over: false, last_result: null }),
        submit: build({
          phase: 'submit',
          clue: 'a lonely lighthouse',
          storyteller_id: players[2].player_id,
          storyteller_name: players[2].name,
          submitted: false,
          game_over: false,
        }),
        vote: build({
          phase: 'vote',
          clue: 'a lonely lighthouse',
          storyteller_id: guesser,
          storyteller_name: players[1].name,
          pool_cards: pool,
          your_submission: pool[0].card_id,
          votes_cast: 1,
          voted_ids: [players[2].player_id],
          votes_by_card: {},
          voted: false,
          game_over: false,
        }),
        result: build({
          phase: 'story',
          round: 2,
          clue: null,
          storyteller_id: guesser,
          storyteller_name: players[1].name,
          game_over: false,
          last_result: {
            case: 'partial',
            storyteller_id: players[2].player_id,
            story_card: pool[1].card_id,
            clue: 'a lonely lighthouse',
            correct_voters: [players[0].player_id, players[1].player_id],
            vote_counts: { [pool[1].card_id]: 2, [pool[2].card_id]: 1, [pool[3].card_id]: 0, [pool[0].card_id]: 0 },
            card_owners: {
              [pool[0].card_id]: players[0].player_id,
              [pool[1].card_id]: players[2].player_id,
              [pool[2].card_id]: players[1].player_id,
              [pool[3].card_id]: players[3].player_id,
            },
            scores_delta: {
              [players[0].player_id]: 3,
              [players[1].player_id]: 4,
              [players[2].player_id]: 3,
              [players[3].player_id]: 0,
            },
            pool_cards: pool.map(card => card.card_id),
            votes_by_card: votesByCard,
            agent_reasons: {
              [players[2].player_id]: { card: 'Picked the card with the widest reading.' },
              [players[1].player_id]: { card: 'Decoy play reason.', vote: 'The clue fits this one best.' },
              [players[3].player_id]: { vote: 'This one also matches the clue.' },
            },
          },
        }),
        gameover: build({
          phase: 'game_over',
          game_over: true,
          winner: [players[0].player_id],
          clue: null,
        }),
      };
    });

    const votingCases = {
      unvoted: phases.vote,
      voted: {
        ...phases.vote,
        view: {
          ...phases.vote.view,
          voted: true,
          vote_card_id: phases.vote.view.pool_cards[1].card_id,
          votes_cast: 2,
          voted_ids: [phases.vote.view.you, ...phases.vote.view.voted_ids],
        },
      },
      storyteller: {
        ...phases.vote,
        view: { ...phases.vote.view, storyteller_id: phases.vote.view.you },
      },
      legacy: {
        ...phases.vote,
        view: {
          ...phases.vote.view,
          voted_ids: undefined,
          votes_by_card: phases.result.view.last_result.votes_by_card,
        },
      },
    };
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      for (const [name, payload] of Object.entries(votingCases)) {
        await page.evaluate(data => renderAidixitGameState(data), payload);
        await settle(page);
        const expected = payload.view.players.length - 1;
        const prefix = name === 'storyteller' ? '' : `${payload.view.voted ? '✅ Voted' : '⏳ Not voted'} · `;
        const votedIds = Array.isArray(payload.view.voted_ids)
          ? payload.view.voted_ids
          : Object.values(payload.view.votes_by_card || {}).flat().map(vote => vote.player_id);
        const pending = payload.view.players
          .filter(player => player.player_id !== payload.view.storyteller_id && !votedIds.includes(player.player_id))
          .map(player => player.name);
        const waiting = pending.length ? ` · waiting for ${pending.join(', ')}` : '';
        assert.equal(await page.locator('#aidixitPoolNote').textContent(),
          `${prefix}${payload.view.votes_cast}/${expected} votes in${waiting}`,
          `${name}: voting progress is wrong at ${width}px`);
        const markers = await page.locator('#aidixitPlayers .aidixit-seat-vote').evaluateAll(nodes =>
          nodes.map(node => ({ done: node.classList.contains('is-done'), text: node.textContent.trim() })));
        assert.equal(markers.filter(marker => !marker.done).length, pending.length,
          `${name}: pending markers are wrong at ${width}px`);
        const voters = votedIds.filter(id => id !== payload.view.storyteller_id);
        assert.equal(markers.filter(marker => marker.done).length, voters.length,
          `${name}: voted markers are wrong at ${width}px`);
        assert(markers.every(marker => marker.text === (marker.done ? '✅' : '⏳')),
          `${name}: vote markers use the wrong glyph at ${width}px`);
        assert.equal(await page.locator('#aidixitPool .aidixit-votes, #aidixitPool .aidixit-card-votes, #aidixitPool .aidixit-card-owner').count(), 0,
          `${name}: voting results leaked at ${width}px`);
        assert.equal(await page.locator('#aidixitPool .aidixit-card-story').count(), 0,
          `${name}: the storyteller card leaked at ${width}px`);
        const candidates = page.locator('#aidixitPool .aidixit-card:not(.is-mine) .aidixit-card-img');
        await candidates.first().click();
        const canVote = name !== 'voted' && name !== 'storyteller';
        assert.equal(await page.locator('#aidixitPool .aidixit-card-overlay').count(), canVote ? 1 : 0,
          `${name}: voting availability changed at ${width}px`);
        await page.keyboard.press('Escape');
      }
    }

    // Last Round detail: the Story mark must never sit on the voter list, and
    // the voters have to be readable names rather than bare colour dots.
    await page.evaluate(data => renderAidixitGameState(data), phases.result);
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await page.evaluate(() => setAidixitResultOpen(true));
      await settle(page);
      const detail = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#aidixitRoundNoticeCards .aidixit-card'));
        return cards.map(card => {
          const story = card.querySelector('.aidixit-card-story');
          const voters = card.querySelector('.aidixit-votes');
          const owner = card.querySelector('.aidixit-card-owner');
          const frame = card.querySelector('.aidixit-card-frame').getBoundingClientRect();
          const ownerBox = owner?.getBoundingClientRect();
          const names = Array.from(card.querySelectorAll('.aidixit-voter-name')).map(node => node.textContent.trim());
          const reason = card.querySelector('.aidixit-card-reason');
          const reasonBox = reason?.getBoundingClientRect();
          const cardBox = card.getBoundingClientRect();
          const reasonOverlapsVoters = (() => {
            if (!reason || !voters) return false;
            const a = reason.getBoundingClientRect();
            const b = voters.getBoundingClientRect();
            return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          })();
          const reasonSpills = Boolean(reason && (reasonBox.right > cardBox.right + 1
            || reasonBox.left < cardBox.left - 1
            || reason.scrollWidth > reason.clientWidth + 1));
          const overlaps = (() => {
            if (!story || !voters) return false;
            const a = story.getBoundingClientRect();
            const b = voters.getBoundingClientRect();
            return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          })();
          const spills = voters
            ? voters.getBoundingClientRect().right > card.getBoundingClientRect().right + 1
            : false;
          return {
            isStory: !!story, names, overlaps, spills,
            reasonText: reason?.textContent || '',
            reasonSpills, reasonOverlapsVoters,
            ownerId: owner?.dataset.playerId,
            ownerText: owner?.textContent,
            ownerColour: owner && getComputedStyle(owner).borderLeftColor,
            ownerOverlaps: Boolean(ownerBox && Array.from(card.querySelectorAll('.aidixit-card-badge, .aidixit-zoom-btn, .aidixit-votes')).some(node => {
              const bounds = node.getBoundingClientRect();
              return ownerBox.left < bounds.right - 1 && bounds.left < ownerBox.right - 1
                && ownerBox.top < bounds.bottom - 1 && bounds.top < ownerBox.bottom - 1;
            })),
            ownerSpills: Boolean(owner && (ownerBox.right > frame.right + 1
              || ownerBox.bottom > frame.bottom + 1 || ownerBox.left < frame.left - 1 || ownerBox.top < frame.top - 1
              || owner.scrollWidth > owner.clientWidth + 1)),
          };
        });
      });
      assert(detail.length > 0, `no result cards at ${width}px`);
      assert(detail.some(card => card.isStory), `no Story mark on the result cards at ${width}px`);
      detail.forEach((card, index) => {
        assert.equal(card.overlaps, false, `Story mark covers the voters on card ${index} at ${width}px`);
        assert.equal(card.spills, false, `voter list spills out of card ${index} at ${width}px`);
        const cardId = phases.result.view.last_result.pool_cards[index];
        const ownerId = phases.result.view.last_result.card_owners[cardId];
        const owner = phases.result.view.players.find(player => player.player_id === ownerId);
        assert.equal(card.ownerId, ownerId, `wrong owner on card ${index} at ${width}px`);
        assert.equal(card.ownerText, `Played by ${owner.name}`, `missing owner name on card ${index} at ${width}px`);
        const expectedColour = owner.color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
        assert.equal(card.ownerColour, `rgb(${expectedColour.slice(1).map(channel => parseInt(channel, 16)).join(', ')})`,
          `wrong owner colour on card ${index} at ${width}px`);
        assert.equal(card.ownerOverlaps, false, `owner overlaps another badge or voters on card ${index} at ${width}px`);
        assert.equal(card.ownerSpills, false, `owner spills out of card ${index} at ${width}px`);
        // The reveal shows why Agent bots voted for a card, and on the story
        // card why an Agent storyteller chose it. It never shows why an
        // Agent played a decoy.
        const settled = phases.result.view.last_result;
        const voteReasons = settled.agent_reasons;
        const settledStoryteller = phases.result.view.players
          .find(player => player.player_id === settled.storyteller_id);
        const expectedReason = [
          ...(cardId === settled.story_card && voteReasons[settled.storyteller_id]?.card
            ? [`🤖 ${settledStoryteller.name} (storyteller): ${voteReasons[settled.storyteller_id].card}`]
            : []),
          ...(settled.votes_by_card[cardId] || [])
            .map(vote => (voteReasons[vote.player_id]?.vote
              ? `🤖 ${vote.name}: ${voteReasons[vote.player_id].vote}` : null))
            .filter(Boolean),
        ].join(' · ');
        assert.equal(card.reasonText, expectedReason,
          `wrong Agent vote reason on card ${index} at ${width}px`);
        assert.equal(card.reasonSpills, false, `Agent vote reason spills out of card ${index} at ${width}px`);
        assert.equal(card.reasonOverlapsVoters, false, `Agent vote reason covers the voters on card ${index} at ${width}px`);
      });
      assert.equal(detail.filter(card => card.reasonText).length, 2,
        `expected two Agent reason lines at ${width}px`);
      const settled = phases.result.view.last_result;
      const storyIndex = settled.pool_cards.indexOf(settled.story_card);
      const settledStoryteller = phases.result.view.players
        .find(player => player.player_id === settled.storyteller_id);
      assert(detail[storyIndex].reasonText.startsWith(
        `🤖 ${settledStoryteller.name} (storyteller): Picked the card with the widest reading.`),
      `the Agent storyteller's reason for choosing its card is missing at ${width}px`);
      assert.equal(detail.some(card => card.reasonText.includes('Decoy play reason.')), false,
        `decoy play reasons must stay out of the reveal at ${width}px`);
      const named = detail.flatMap(card => card.names);
      assert(named.length > 0 && named.every(name => name.length > 0),
        `voters are not named at ${width}px: ${JSON.stringify(named)}`);
      await page.screenshot({ path: `${output}/lastround-${width}px.png`, fullPage: true });
    }

    // A storyteller with no Agent card reason (a person, or a built-in bot)
    // gets no choice note, and decoy play reasons stay hidden either way.
    const humanStory = JSON.parse(JSON.stringify(phases.result));
    delete humanStory.view.last_result.agent_reasons[humanStory.view.last_result.storyteller_id];
    await page.evaluate(data => renderAidixitGameState(data), humanStory);
    await page.evaluate(() => setAidixitResultOpen(true));
    const humanReasons = await page.locator('#aidixitRoundNoticeCards .aidixit-card-reason').allTextContents();
    assert.equal(humanReasons.length, 2, 'a human storyteller changed the number of Agent reason lines');
    assert.equal(humanReasons.some(line => line.includes('(storyteller)')), false,
      `a storyteller with no Agent choice reason got a choice note: ${JSON.stringify(humanReasons)}`);
    assert.equal(humanReasons.some(line => line.includes('Decoy play reason.')), false,
      'decoy play reasons leaked when the storyteller is not an Agent');

    const legacyResult = JSON.parse(JSON.stringify(phases.result));
    delete legacyResult.view.last_result.card_owners;
    delete legacyResult.view.last_result.agent_reasons;
    await page.evaluate(data => renderAidixitGameState(data), legacyResult);
    await page.evaluate(() => setAidixitResultOpen(true));
    const legacyOwners = await page.locator('#aidixitRoundNoticeCards .aidixit-card-owner').allTextContents();
    legacyResult.view.last_result.pool_cards.forEach((cardId, index) => {
      const owner = legacyResult.view.players.find(player => player.player_id === legacyResult.view.last_result.storyteller_id);
      const name = cardId === legacyResult.view.last_result.story_card ? owner.name : 'Unknown';
      assert.equal(legacyOwners[index], `Played by ${name}`, 'legacy results guessed a missing owner');
    });
    assert.equal(await page.locator('#aidixitRoundNoticeCards .aidixit-card-reason').count(), 0,
      'legacy results invented an Agent reason line');

    const longNames = JSON.parse(JSON.stringify(phases.result));
    longNames.view.players[0].name = 'AveryLighthouseKeeperWithAVeryLongUnbrokenName';
    longNames.view.players[1].name = '星空下喜欢画画的玩家带着一个很长很长的名字';
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(data => renderAidixitGameState(data), longNames);
      await page.evaluate(() => setAidixitResultOpen(true));
      await settle(page);
      const ownerOverflow = await page.locator('#aidixitRoundNoticeCards .aidixit-card-owner').evaluateAll(owners =>
        owners.some(owner => owner.scrollWidth > owner.clientWidth + 1
          || owner.getBoundingClientRect().right > owner.closest('.aidixit-card').getBoundingClientRect().right + 1));
      assert.equal(ownerOverflow, false, `long owner names overflow at ${width}px`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false,
        `long owner names cause horizontal scrolling at ${width}px`);
      await page.screenshot({ path: `${output}/owners-long-${width}px.png`, fullPage: true });
    }

    await page.setViewportSize({ width: 1440, height: 950 });
    await page.evaluate(data => renderAidixitGameState(data), phases.result);
    await page.evaluate(() => setAidixitResultOpen(true));
    const ownerLabel = page.locator('#aidixitRoundNoticeCards .aidixit-card-owner').first();
    const ownerTooltip = page.locator('#aidixitOwnerTooltip');
    await ownerLabel.hover();
    await ownerTooltip.waitFor({ state: 'visible' });
    assert.match(await ownerTooltip.textContent(), /Played by/);
    await page.locator('#aidixitPromptBox').hover();
    await ownerTooltip.waitFor({ state: 'hidden' });
    await ownerLabel.click();
    await ownerTooltip.waitFor({ state: 'visible' });
    await ownerTooltip.waitFor({ state: 'hidden', timeout: 4000 });
    await page.locator('#aidixitExplainBtn').click();
    await ownerLabel.click();
    await page.locator('dialog.obg-explain-dialog[open]').waitFor();
    assert.match(await page.locator('dialog.obg-explain-dialog .obg-explain-text').textContent(), /Played by/);
    assert.equal(await ownerTooltip.isVisible(), false, 'tooltip opened during Explain');
    await page.keyboard.press('Escape');

    await page.evaluate(data => renderAidixitGameState(data), phases.result);
    await page.evaluate(() => setAidixitResultOpen(true));
    const reasonLine = page.locator('#aidixitRoundNoticeCards .aidixit-card-reason').first();
    await reasonLine.click();
    await ownerTooltip.waitFor({ state: 'visible' });
    const reasonTooltip = await ownerTooltip.textContent();
    assert.match(reasonTooltip, /The clue fits this one best\./);
    assert.match(reasonTooltip, /Picked the card with the widest reading\./);
    assert.doesNotMatch(reasonTooltip, /Decoy play reason\./);
    await ownerTooltip.waitFor({ state: 'hidden', timeout: 4000 });

    const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      await touchContext.addInitScript(credentials => {
        Object.entries(credentials).forEach(([key, value]) => localStorage.setItem(key, value));
      }, await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))));
      const touchPage = await touchContext.newPage();
      await touchPage.route('https://fonts.googleapis.com/**', route => route.abort());
      await touchPage.goto(base);
      await touchPage.waitForFunction(() => isGameAssetsLoaded('aidixit') && currentGameType === 'aidixit');
      await touchPage.evaluate(data => renderAidixitGameState(data), phases.result);
      await touchPage.evaluate(() => setAidixitResultOpen(true));
      const labels = touchPage.locator('#aidixitRoundNoticeCards .aidixit-card-owner');
      const tooltip = touchPage.locator('#aidixitOwnerTooltip');
      await labels.first().tap();
      await tooltip.waitFor({ state: 'visible' });
      const firstText = await labels.first().textContent();
      assert((await tooltip.textContent()).startsWith(firstText), 'touch tooltip has the wrong owner');
      await labels.nth(1).tap();
      const secondText = await labels.nth(1).textContent();
      assert((await tooltip.textContent()).startsWith(secondText), 'second tap did not replace the tooltip');
      await tooltip.waitFor({ state: 'hidden', timeout: 4000 });
      await touchPage.screenshot({ path: `${output}/owners-touch-390px.png`, fullPage: true });
    } finally {
      await touchContext.close();
    }

    const reports = [];
    for (const [name, payload] of Object.entries(phases)) {
      await page.evaluate(data => renderAidixitGameState(data), payload);
      for (const [width, height] of WIDTHS) {
        await page.setViewportSize({ width, height });
        await settle(page);
        const report = await auditLayout(page, width, name);
        reports.push(report);
        assert.equal(report.pageOverflow, false, `${name}: page overflows horizontally at ${width}px`);
        assert.equal(report.bodyOverflow, false, `${name}: body overflows horizontally at ${width}px`);
        assert.equal(report.panelOverflow, false, `${name}: panel overflows horizontally at ${width}px`);
        assert.deepEqual(report.clipped, [], `${name}: content clipped at ${width}px`);
        assert.equal(report.overlaps, 0, `${name}: ${report.overlaps} cards overlap at ${width}px`);
        assert.equal(report.headerActionsVisible, true, `${name}: header actions hidden at ${width}px`);
        assert.equal(report.reconnectStyle.whiteSpace, 'nowrap', `${name}: Reconnect wraps at ${width}px`);
        assert.equal(report.helpStyle.whiteSpace, 'nowrap', `${name}: Help wraps at ${width}px`);
        assert.equal(report.explainStyle.whiteSpace, 'nowrap', `${name}: Explain wraps at ${width}px`);
        const helpMid = report.help.y + report.help.height / 2;
        const reconnectMid = report.reconnect.y + report.reconnect.height / 2;
        assert(Math.abs(helpMid - reconnectMid) <= 4, `${name}: Help left the title row at ${width}px`);
        const minCard = width <= 360 ? 120 : 150;
        assert(report.smallestCard === 0 || report.smallestCard >= minCard,
          `${name}: card only ${report.smallestCard}px wide at ${width}px, expected >= ${minCard}`);
        // The board has to use the screen rather than shrink into a corner.
        assert(report.rootBottom >= report.viewport * 0.88,
          `${name}: board stops at ${report.rootBottom}px of a ${report.viewport}px screen at ${width}px`);
        assert(report.docHeight <= report.viewport * 1.08,
          `${name}: page scrolls to ${report.docHeight}px on a ${report.viewport}px screen at ${width}px`);
        if (width >= 1080) {
          assert(report.scores.x >= report.stage.right - 1,
            `${name}: scoreboard is not in the side rail at ${width}px`);
        }
        if (name === 'vote') {
          // Who has voted and who has not must be readable at a glance.
          assert(report.voteTags.some(tag => tag.done), `no voted marker at ${width}px`);
          assert(report.voteTags.some(tag => !tag.done), `no pending marker at ${width}px`);
          assert.match(report.poolNote, /waiting for/,
            `pool header does not name the pending voters at ${width}px: "${report.poolNote}"`);
          assert(report.poolNote.includes(report.myName),
            `pending list does not include this player at ${width}px: "${report.poolNote}"`);
        }
        assert.equal(report.title, '🖼️ AI 画物语', `${name}: panel title lost at ${width}px`);
        await page.screenshot({ path: `${output}/${name}-${width}px.png`, fullPage: true });
      }
    }

    // Phone screens should keep the hand and the scoreboard together.
    const vote320 = reports.find(item => item.label === 'vote' && item.width === 320);
    assert(vote320.scores.bottom <= vote320.prompt.bottom + 260, 'scoreboard drifted far from the prompt at 320px');

    // While voting the pool is the subject, so it sits on top and the hand
    // starts folded until the player asks for it.
    for (const width of WIDTHS.map(item => item[0])) {
      const report = reports.find(item => item.label === 'vote' && item.width === width);
      assert(report.poolTop < report.handBlockTop, `pool is not above the hand during voting at ${width}px`);
      assert.equal(report.handHidden, true, `hand is not folded during voting at ${width}px`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    await page.evaluate(data => renderAidixitGameState(data), phases.vote);
    assert.equal(await page.locator('#aidixitHand').isVisible(), false, 'hand should start folded while voting');
    await page.locator('#aidixitHandToggle').click();
    assert.equal(await page.locator('#aidixitHand').isVisible(), true, 'tapping the hand header did not open it');
    assert.equal(await page.locator('#aidixitHandToggle').getAttribute('aria-expanded'), 'true');
    await page.locator('#aidixitHandToggle').click();
    assert.equal(await page.locator('#aidixitHand').isVisible(), false, 'tapping again did not fold the hand');
    await page.setViewportSize({ width: 1440, height: 950 });
    await settle(page);

    fs.writeFileSync(`${output}/report.json`, JSON.stringify(reports, null, 2));
    assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
    console.log(`AI Dixit UI passed: ${reports.length} width/phase combinations, screenshots in ${output}/`);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
