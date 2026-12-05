(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "kronologic",
    "title": {
      "zh": "时空神探：巴黎 1920",
      "en": "Kronologic: Paris 1920"
    },
    "basic": {
      "win": {
        "zh": "找出案件指定的会面人物、房间和时段即可破案。",
        "en": "Solve the case by identifying the person, room and time of the required meeting."
      },
      "turn": {
        "zh": "询问一个房间与时段或房间与人物的组合，或提交完整指认。",
        "en": "Ask about a room and time or a room and person, or submit a complete accusation."
      },
      "key": {
        "zh": "把公开数量和自己的私密细节结合，逐步还原六人的移动路线。",
        "en": "Combine public counts and your private details to reconstruct the six characters’ routes."
      }
    },
    "rules": {
      "en": "<h3>Movement and questions</h3><p>Six characters move through six connected rooms across six time slots. Everyone knows their positions at time 1. Each subsequent time must move through a corridor, never stay in place. Several characters can share a room. Ask room plus time to reveal the public occupant count and one private character. Ask room plus person to reveal the public visit count and one private exact time. Person plus time cannot be asked directly.</p><h3>Clues and review</h3><p>Each public clue(📣) has its private row(🔒), visible only to the asker. A count of zero or six gives no useful private detail, so the same player receives an extra action after clue review. All remaining human investigators confirm Next Round before play continues. Repeating a question returns the same private detail.</p><h3>Accusation and notes</h3><p>On your turn, name a person, room and time. Other remaining investigators may submit secret answers in the same window or abstain. All answers are checked together and all correct players share victory. A wrong answer eliminates its author without revealing the solution. If everyone is eliminated, the case fails. Solo awards depend on question-count thresholds. Private notes cycle through unknown, possible, excluded and confirmed, and survive reconnects. Full routes appear only after the case ends.</p>"
    }
  });
})();
