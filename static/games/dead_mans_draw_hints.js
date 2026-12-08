(function (root) {
  "use strict";
  const CAVEAT = "Hints use public information only, plus your own Oracle peek. Every Bank and the discard pile are face up, so the draw pile composition can be counted. Hints never act for you.";
  const result = (summary, items) => ({ summary, items, caveat: CAVEAT });
  const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });
  const HOOK_VALUE = { anchor: 1.2, cannon: 1.0, chest: 0.3, hook: 0.2, key: 0.3, kraken: -2.0, map: 0.3, mermaid: 0.0, oracle: 0.8, sword: 1.5 };
  const HOOK_NOTE = {
    anchor: "It protects everything already in the Play Area.",
    cannon: "It lets you discard an opponent card again.",
    chest: "It comes back to your Bank and can complete a Key and Chest pair.",
    hook: "It chains into another Hook.",
    key: "It comes back to your Bank and can complete a Key and Chest pair.",
    kraken: "It forces two more cards before you may bank.",
    map: "It reveals three discard cards and forces one into the Play Area.",
    mermaid: "It simply returns to your Bank.",
    oracle: "It shows the next card again.",
    sword: "It steals another opponent card."
  };

  function suitsOf(view) { return (view && view.catalog && view.catalog.suits) || []; }

  function cardOf(view, id) {
    const suit = suitsOf(view)[Math.floor(id / 6)];
    if (!suit) return { id, suit: "?", value: 0, name: "?" };
    return { id, suit: suit.id, value: suit.values[id % 6], name: suit.name };
  }

  function allCards(view) {
    const total = suitsOf(view).length * 6;
    const cards = [];
    for (let id = 0; id < total; id += 1) cards.push(cardOf(view, id));
    return cards;
  }

  function knownIds(view) {
    const ids = [];
    (view.discard || []).forEach((id) => ids.push(id));
    (view.river || []).forEach((entry) => ids.push(entry.card));
    (view.map_options || []).forEach((id) => ids.push(id));
    (view.players || []).forEach((player) => {
      Object.values(player.bank || {}).forEach((stack) => stack.forEach((id) => ids.push(id)));
    });
    return new Set(ids);
  }

  function deckCards(view) {
    const known = knownIds(view);
    return allCards(view).filter((card) => !known.has(card.id));
  }

  function topValue(view, bank, suit) {
    const stack = (bank || {})[suit];
    return stack && stack.length ? cardOf(view, stack[0]).value : 0;
  }

  function gainOf(view, bank, card) {
    return Math.max(0, card.value - topValue(view, bank, card.suit));
  }

  function riverCards(view) {
    return (view.river || []).map((entry) => Object.assign(cardOf(view, entry.card), { protected: !!entry.protected }));
  }

  function riverGain(view, bank, onlyProtected) {
    return riverCards(view)
      .filter((card) => !onlyProtected || card.protected)
      .reduce((total, card) => total + gainOf(view, bank, card), 0);
  }

  function stackLoss(view, bank, suit) {
    const stack = (bank || {})[suit] || [];
    if (!stack.length) return 0;
    const next = stack.length > 1 ? cardOf(view, stack[1]).value : 0;
    return cardOf(view, stack[0]).value - next;
  }

  function nameOf(view, playerId) {
    const player = (view.players || []).find((entry) => entry.player_id === playerId);
    return player ? player.name : "another player";
  }

  function pct(value) { return Math.round(value * 100); }

  function rank(items) { return items.sort((left, right) => right.score - left.score); }

  function advice(summary, items) {
    const ranked = rank(items);
    return result(summary, ranked);
  }

  function decideAdvice(view, me, legal) {
    const river = riverCards(view);
    const suits = new Set(river.map((card) => card.suit));
    const deck = deckCards(view);
    const bust = deck.filter((card) => suits.has(card.suit));
    const safe = deck.filter((card) => !suits.has(card.suit));
    const bustChance = deck.length ? bust.length / deck.length : 1;
    const gainNow = riverGain(view, me.bank, false);
    const protectedGain = riverGain(view, me.bank, true);
    const expected = safe.length ? safe.reduce((total, card) => total + gainOf(view, me.bank, card), 0) / safe.length : 0;
    const kraken = view.kraken_needed || 0;
    const items = [];
    if (legal.includes("bank")) {
      items.push(item("Bank now for +" + gainNow,
        protectedGain ? "Safe. The Anchor already protects " + protectedGain + " of that." : "Safe. Nothing in the Play Area can be lost.",
        { type: "bank" }, gainNow));
    }
    if (legal.includes("draw")) {
      const value = (1 - bustChance) * (gainNow + expected) + bustChance * protectedGain;
      const reason = safe.length + " of " + deck.length + " cards are safe, so the next flip busts " + pct(bustChance)
        + "% of the time. A safe card adds about " + expected.toFixed(1) + " on average and a bust keeps only the "
        + protectedGain + " the Anchor protects." + (kraken ? " The Kraken still forces " + kraken + " more card(s)." : "");
      items.push(item("Flip another card", reason, { type: "draw" }, value));
    }
    if (!items.length) return result("No decision is available.", []);
    const best = items.slice().sort((left, right) => right.score - left.score)[0];
    const summary = best.action.type === "bank"
      ? "Banking now is the safer line (+" + gainNow + ")."
      : "Flipping has the better expected value (" + best.score.toFixed(1) + " against " + gainNow + " for banking).";
    return advice(summary, items);
  }

  function oracleAdvice(view, me, legal) {
    if (view.oracle_card == null) {
      return result("Waiting for the Oracle decision.", [item("Oracle peek", "Only the player who peeked decides whether to play the card or bank.")]);
    }
    const card = cardOf(view, view.oracle_card);
    const suits = new Set(riverCards(view).map((entry) => entry.suit));
    const gain = gainOf(view, me.bank, card);
    const items = [];
    if (suits.has(card.suit)) {
      if (legal.includes("oracle_bank")) {
        items.push(item("Bank instead", card.name + " " + card.value + " repeats a suit already in the Play Area, so playing it busts.", { type: "oracle_bank" }, 100));
      }
      items.push(item("Play " + card.name + " " + card.value, "It busts the turn and the Play Area sinks.", { type: "oracle_play" }, -100));
    } else {
      const forced = ["hook", "sword", "map", "kraken"].includes(card.suit);
      items.push(item("Play " + card.name + " " + card.value,
        "Safe. It adds about " + gain + " and you may bank right after." + (forced ? " Its Suit Ability still resolves first." : ""),
        { type: "oracle_play" }, 100 + gain));
      if (legal.includes("oracle_bank")) {
        items.push(item("Bank instead", "Leaves about " + gain + " points unclaimed for no benefit.", { type: "oracle_bank" }, gain));
      }
    }
    return advice(items[0].action.type === "oracle_play" && items[0].score > 0
      ? "The peeked card is safe, so play it." : "The peeked card would bust you, so bank.", items);
  }

  function mapAdvice(view, me) {
    const suits = new Set(riverCards(view).map((entry) => entry.suit));
    const items = (view.options.cards || []).map((id) => {
      const card = cardOf(view, id);
      const safe = !suits.has(card.suit);
      const gain = gainOf(view, me.bank, card);
      return item("Play " + card.name + " " + card.value,
        safe ? "Safe and worth about " + gain + "." : "It repeats a suit in the Play Area, so it busts.",
        { type: "map_pick", card: id }, safe ? 100 + gain : -100 - card.value);
    });
    if (!items.length) return result("No Map card is available.", []);
    return advice(items[0].score > 0 ? "Pick a card that keeps the turn alive." : "Every revealed card busts you, so lose the cheapest one.", items);
  }

  function hookAdvice(view, me) {
    const suits = new Set(riverCards(view).map((entry) => entry.suit));
    const items = (view.options.suits || []).map((suit) => {
      const stack = me.bank[suit] || [];
      const card = cardOf(view, stack[0]);
      const safe = !suits.has(suit);
      return item("Hook " + card.name + " " + card.value,
        safe ? HOOK_NOTE[suit] || "It returns to your Bank." : "It repeats a suit in the Play Area, so it busts.",
        { type: "hook_pick", suit }, safe ? 100 + (HOOK_VALUE[suit] || 0) : -100 - card.value);
    });
    if (!items.length) return result("No Hook target is available.", []);
    return advice("A Hook is mandatory, so choose the stack that helps most.", items);
  }

  function swordAdvice(view, me) {
    const suits = new Set(riverCards(view).map((entry) => entry.suit));
    const items = (view.options.targets || []).map((target) => {
      const rival = view.players.find((player) => player.player_id === target.target);
      const card = cardOf(view, rival.bank[target.suit][0]);
      const safe = !suits.has(target.suit);
      const gain = gainOf(view, me.bank, card);
      const loss = stackLoss(view, rival.bank, target.suit);
      return item("Steal " + card.name + " " + card.value + " from " + rival.name,
        safe ? "Safe. It adds about " + gain + " to your Bank and costs " + rival.name + " " + loss + "."
          : "It repeats a suit in the Play Area, so it busts.",
        { type: "sword_pick", target: target.target, suit: target.suit }, safe ? 100 + gain + loss * 0.5 : -100 - card.value);
    });
    if (!items.length) return result("No Sword target is available.", []);
    return advice("A Sword is mandatory, so take the card that pays best.", items);
  }

  function cannonAdvice(view, me) {
    const rivals = view.players.filter((player) => player.player_id !== view.you);
    const best = rivals.reduce((top, player) => Math.max(top, player.score), -1);
    const items = (view.options.targets || []).map((target) => {
      const rival = view.players.find((player) => player.player_id === target.target);
      const card = cardOf(view, rival.bank[target.suit][0]);
      const loss = stackLoss(view, rival.bank, target.suit);
      const leader = rival.score === best;
      return item("Discard " + rival.name + "'s " + card.name + " " + card.value,
        "Costs " + rival.name + " " + loss + " point(s)" + (leader ? " and they lead the table." : "."),
        { type: "cannon_pick", target: target.target, suit: target.suit }, loss * (leader ? 0.6 : 0.25));
    });
    if (!items.length) return result("No Cannon target is available.", []);
    return advice("A Cannon is mandatory, so hit the stack that costs an opponent most.", items);
  }

  function build(view, context) {
    const options = context || {};
    if (!view) {
      return result("The game has not started.", [item("Ready up in Room Control", "Dead Man's Draw needs 2-4 players. Add bots or invite friends, then use Start. There are no in-game setup choices.")]);
    }
    const me = (view.players || []).find((player) => player.player_id === view.you);
    if (!me) {
      return result("Spectating - no actions are available.", [item("Watch the Play Area", "Every Bank and the discard pile are public, so you can follow the count while the table plays.")]);
    }
    if (view.game_over) {
      return result("The game is over. Everyone has confirmed.", [item("Play Again in Room Control", "The final scores are locked and Room Control offers Play Again.")]);
    }
    if (view.phase === "final_review") {
      const ready = (view.ready || []).includes(view.you);
      return result(ready ? "Waiting for the rest of the table to confirm." : "Review the final scores and confirm.",
        [item("Confirm the final scores", "Every player must confirm before Room Control allows Play Again.", ready ? null : { type: "confirm_end" }, 1)]);
    }
    const legal = view.legal_actions || [];
    if (!legal.length) {
      const active = view.active_player ? nameOf(view, view.active_player) : "the table";
      return result("Waiting for " + active + ".", [item("Follow the Play Area",
        (view.river || []).length + " card(s) in the Play Area and " + view.deck_count + " left in the draw pile. Your Bank scores " + me.score + " so far.")]);
    }
    if (options.inFlight) {
      return result("Your action is being sent.", [item("Wait for the table", "The server is applying your last decision.")]);
    }
    if (view.phase === "draw") {
      return result("Your turn: flip the top card.", [item("Flip the top card", view.deck_count + " cards left in the draw pile. The first flip of a turn cannot bust.", { type: "draw" }, 1)]);
    }
    if (view.phase === "decide") return decideAdvice(view, me, legal);
    if (view.phase === "oracle") return oracleAdvice(view, me, legal);
    if (view.phase === "map") return mapAdvice(view, me);
    if (view.phase === "hook") return hookAdvice(view, me);
    if (view.phase === "sword") return swordAdvice(view, me);
    if (view.phase === "cannon") return cannonAdvice(view, me);
    return result("No hint is available for this step.", []);
  }

  root.deadMansDrawHintTools = { build, deckCards, cardOf };
  if (typeof module !== "undefined" && module.exports) module.exports = { build, deckCards, cardOf };
})(typeof window !== "undefined" ? window : globalThis);
