(function (root) {
  "use strict";

  function build(view, context = {}) {
    const caveat = "Only your hand, authorized peeks and public information are used. Estimates describe tendencies, not the hidden card. Hints never select or play for you. Mix your play so opponents cannot predict every bluff.";
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });
    if (!view) return result("The game has not started.", [item("Ready up in Room Control", "The classic game needs 2–6 players. Add bots or invite friends, then use Start. There are no in-game setup choices.")]);
    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    const name = (playerId) => players.find((player) => player.player_id === playerId)?.name || "Guest";
    const creatures = view.creatures || [];
    const label = (kind) => creatures.find((entry) => entry.id === kind)?.en || kind;
    const count = (player, kind) => player?.counts?.[kind] || 0;
    const limit = view.loss_limit || 4;
    const legal = view.legal_actions || [];
    const pending = view.pending;
    const risk = (player, kind, givingLast = false) => player.hand_count === 0 || givingLast ? 160 : count(player, kind) + 1 >= limit ? 140 : 1 + 1.8 * count(player, kind) + count(player, kind) ** 2;
    const pressure = (player, kind) => `${name(player.player_id)} has ${count(player, kind)}/${limit} ${label(kind)} penalties`;
    const danger = (player, kind) => count(player, kind) + 1 >= limit ? "one more would lose" : `${limit - count(player, kind) - 1} more after this before losing`;
    const profile = (playerId) => view.profiles?.[playerId] || { truth: 0, lie: 0, believe: 0, doubt: 0 };

    if (!own) return result("Spectating — no actions are available.", [item("Watch the public collections and claims", "You cannot choose cards, peek, judge or confirm for a player. Other hands and the current face-down creature stay private.")]);
    if (view.game_over) return result("The game is over. Everyone has confirmed.", [item("Review the result, then choose Play Again", `${name(view.loser)} lost. ${view.loss_reason === "empty_hand" ? "They had no card to open the next exchange." : `They collected ${limit} of one creature.`} Every other player shares the win. Play Again deals a new game with the same players.`)]);
    if (["review", "final_review"].includes(view.phase)) {
      const final = view.phase === "final_review";
      const last = view.last_result;
      const title = final ? "Confirm results" : "Next Round";
      const description = last ? `${name(last.receiver)} called ${last.believe ? "true" : "false"} and was ${last.correct ? "correct" : "wrong"}. ${name(last.collector)} collected ${label(last.card.kind)}.` : "Review the public result before continuing.";
      const waiting = players.filter((player) => !(view.ready || []).includes(player.player_id)).map((player) => player.name).join(", ");
      return result(final ? "Final results — all players must confirm." : "Reveal — the next exchange is paused.", [
        item("Read the reveal", description),
        legal.includes(final ? "confirm" : "continue")
          ? item(title, final ? "Confirm only after reviewing the loser and collections. Play Again stays unavailable until everyone confirms." : `${name(view.active_player)} opens next because they collected this card. Every player must confirm before that turn starts.`, { type: final ? "confirm" : "continue" })
          : item("Wait for the remaining confirmations", `You have already confirmed. Still waiting for ${waiting || "the other players"}.`)
      ]);
    }
    if (!legal.length) {
      const actor = pending?.receiver || view.active_player;
      const known = pending?.seen?.includes(view.you) ? pending.card : null;
      return result(`Waiting for ${name(actor)} — you cannot act yet.`, [
        item("Watch the current decision", pending ? `${name(pending.sender)} claimed ${label(pending.claim)} to ${name(pending.receiver)}. Only that receiver may judge or, if permitted, peek and pass.` : `${name(actor)} must choose a card, a claim and a recipient.`),
        item("Plan without touching the state", known ? `You previously saw ${label(known.kind)}. That knowledge is private and does not let you change another player's decision.` : `Your largest collection is ${Math.max(0, ...creatures.map((entry) => count(own, entry.id)))}/${limit}. Watch which creatures would put you one card from losing.`)
      ]);
    }
    if (context.inFlight) return result("Your action is being sent.", [item("Wait for the updated table", "Do not submit a second decision. The recommendations refresh when the server accepts or rejects the action.")]);

    if (legal.includes("offer") || legal.includes("pass")) {
      const passing = legal.includes("pass");
      const authorized = passing && pending?.receiver === view.you && pending?.seen?.includes(view.you);
      const hand = view.hand || [];
      const cards = passing ? (authorized && pending.card ? [pending.card] : []) : hand.filter((card, index) => hand.findIndex((other) => other.kind === card.kind) === index);
      if (!cards.length) return result("No usable card is visible.", [item("Wait for a fresh state or reconnect", "A recommendation cannot use an unseen card or invent a legal move.")]);
      const selected = passing ? null : hand.find((card) => card.id === context.card);
      const seen = new Set(pending?.seen || [view.you]);
      const targets = players.filter((player) => player.player_id !== view.you && (view.targets || []).includes(player.player_id) && (!passing || !seen.has(player.player_id)));
      const candidates = [];
      for (const card of selected ? [selected] : cards) {
        for (const target of targets.filter((player) => !context.target || player.player_id === context.target)) {
          const history = profile(target.player_id);
          const samples = history.believe + history.doubt;
          const belief = (history.believe + 2) / (samples + 4);
          for (const claim of creatures.filter((entry) => !context.claim || entry.id === context.claim)) {
            const acceptance = Math.min(0.87, Math.max(0.13, belief - 0.22 * count(target, claim.id) / limit));
            const truthful = card.kind === claim.id;
            const caught = truthful ? 1 - acceptance : acceptance;
            const ownRisk = risk(own, card.kind, !passing && hand.length === 1);
            const targetRisk = risk(target, card.kind);
            const unseen = players.filter((player) => player.player_id !== target.player_id && !seen.has(player.player_id)).length;
            const canPass = unseen > 0;
            const score = caught * targetRisk - (1 - caught) * ownRisk;
            const habit = samples ? `${name(target.player_id)} called true ${history.believe} and false ${history.doubt} times in revealed judgments. This is a ${samples < 5 ? "small" : "historical"} sample, not proof of their next choice.` : "There are no revealed judgments for this opponent yet, so their response is uncertain.";
            const reason = `${pressure(target, card.kind)} — ${danger(target, card.kind)}. You have ${count(own, card.kind)}/${limit} of the actual creature${ownRisk === 160 ? " and taking it back would leave you unable to open next" : ` — ${danger(own, card.kind)} if it comes back`}. ${habit} ${truthful ? "A true claim punishes a false call." : "A bluff punishes a true call."}${canPass ? " They may peek and pass instead, so this direct-judgment ranking is only a heuristic." : " They cannot pass to an unseen player and must judge."}`;
            candidates.push(item(`${passing ? "Pass" : "Offer"} ${label(card.kind)} to ${name(target.player_id)} · claim ${label(claim.id)} (${truthful ? "truth" : "bluff"})`, reason,
              { type: passing ? "pass" : "offer", ...(passing ? {} : { card: selected?.id || card.id }), target: target.player_id, claim: claim.id }, score));
          }
        }
      }
      candidates.sort((first, second) => second.score - first.score || first.title.localeCompare(second.title));
      const ranked = [];
      const truthful = (candidate) => candidate.action.claim === (passing ? pending.card.kind : hand.find((card) => card.id === candidate.action.card).kind);
      for (const candidate of candidates) {
        const duplicate = ranked.some((other) => other.action.target === candidate.action.target && other.action.card === candidate.action.card
          && truthful(other) === truthful(candidate));
        if (!duplicate) ranked.push(candidate);
        if (ranked.length === 3) break;
      }
      const selection = selected || context.claim || context.target ? " Ranked within your current selections. Click empty board space to reconsider other choices." : "";
      const summary = passing ? `You peeked at ${label(pending.card?.kind)} and must pass the same card. You can no longer judge.${selection}`
        : `Choose a hand card, any creature claim and a recipient, then use Offer face down.${selection}`;
      return result(summary, ranked.length ? ranked : [item("Reconsider the selected recipient", "That player is not an eligible unseen recipient. Click empty board space and choose again.")]);
    }

    if (legal.includes("judge") && pending) {
      const sender = players.find((player) => player.player_id === pending.sender);
      const remaining = Object.fromEntries(creatures.map((entry) => [entry.id, Math.max(0, 8 - (view.hand || []).filter((card) => card.kind === entry.id).length - players.reduce((sum, player) => sum + count(player, entry.id), 0))]));
      const total = Object.values(remaining).reduce((sum, value) => sum + value, 0);
      const history = profile(pending.sender);
      const samples = history.truth + history.lie;
      const base = remaining[pending.claim] / Math.max(1, total);
      const honesty = (history.truth + 2.5) / (samples + 5);
      const certain = remaining[pending.claim] === 0 ? false : remaining[pending.claim] === total && total > 0 ? true : null;
      const probability = certain === null ? Math.min(0.94, Math.max(0.06, (honesty + 2 * base) / 3 - 0.12 * count(own, pending.claim) / limit)) : Number(certain);
      const otherKinds = creatures.filter((entry) => entry.id !== pending.claim);
      const otherTotal = otherKinds.reduce((sum, entry) => sum + remaining[entry.id], 0);
      const otherRisk = (player) => otherKinds.reduce((sum, entry) => sum + risk(player, entry.id) * remaining[entry.id], 0) / Math.max(1, otherTotal);
      const assumeTrue = probability * risk(sender, pending.claim) - (1 - probability) * otherRisk(own);
      const assumeFalse = (1 - probability) * otherRisk(sender) - probability * risk(own, pending.claim);
      const fact = certain === false ? `All eight ${label(pending.claim)} cards are already in your hand or public collections, so this claim cannot be true.`
        : certain === true ? `Only ${label(pending.claim)} remains outside your hand and public collections, so this claim must be true.`
          : `${remaining[pending.claim]} of ${total} unseen cards could be ${label(pending.claim)}. ${samples ? `${name(pending.sender)} has ${history.truth} truthful and ${history.lie} false revealed claims.` : "There is no revealed claim history for this sender yet."} This is evidence, not a reveal${players.length === 2 ? "; the ten removed cards are also unseen" : ""}.`;
      const alternativeThreats = otherKinds.filter((entry) => remaining[entry.id] > 0 && count(own, entry.id) + 1 >= limit).map((entry) => entry.en);
      const reading = certain !== null ? "The public count is decisive." : `The card-count and history heuristic ${probability < 0.4 ? "leans toward a false claim" : probability > 0.6 ? "leans toward a true claim" : "does not strongly favor either claim"}. Priority also weighs who would be forced to collect a dangerous card.`;
      const consequences = `${pressure(own, pending.claim)} — ${danger(own, pending.claim)}. ${pressure(sender, pending.claim)} — ${danger(sender, pending.claim)}. ${own.hand_count === 0 ? "Taking any card would also make you open next with an empty hand and lose. " : ""}${sender.hand_count === 0 ? "A correct judgment would make the sender open next empty-handed and lose. " : ""}`;
      const caution = alternativeThreats.length ? `If the claim is false, ${alternativeThreats.join(", ")} could instead complete your losing set, which makes a mistaken True call especially risky.` : "";
      const judgments = [
        item("Call True", `${fact} ${reading} ${consequences}True is correct only if the actual creature matches the latest claim. Otherwise you collect the actual card. ${caution}`, { type: "judge", believe: true }, assumeTrue),
        item("Call False", `${fact} ${reading} ${consequences}False is correct only if the actual creature differs from the latest claim. Otherwise you collect the claimed creature.`, { type: "judge", believe: false }, assumeFalse)
      ];
      if (certain !== null) judgments.sort((first, second) => Number(second.action.believe === certain) - Number(first.action.believe === certain));
      else judgments.sort((first, second) => second.score - first.score);
      if (legal.includes("peek")) {
        const eligible = players.filter((player) => player.player_id !== view.you && !(pending.seen || []).includes(player.player_id));
        const peek = item("Peek & pass", `There are ${eligible.length} eligible unseen recipients. You gain the actual creature before choosing whom to pressure, but peeking commits you to passing. A later correct judgment could still send the penalty back to you. ${consequences}`, { type: "peek" });
        if (certain === null && (Math.max(probability, 1 - probability) < 0.76 || Math.min(risk(own, pending.claim), otherRisk(own)) >= 5)) judgments.unshift(peek);
        else judgments.push(peek);
      }
      return result(`You must respond to ${name(pending.sender)} claiming ${label(pending.claim)}. ${legal.includes("peek") ? "Judge without looking, or peek and commit to passing." : "You cannot peek and pass, so choose True or False."}`, judgments);
    }
    return result("Wait for the next decision.", [item("Read the current table", "No supported decision is currently available. Reconnect if this does not match the board.")]);
  }

  root.cockroachPokerHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
