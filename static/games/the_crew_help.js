(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "the_crew",
    "title": {
      "zh": "宇航员",
      "en": "The Crew (1 / 2)"
    },
    "basic": {
      "win": {
        "zh": "全队完成当前关卡的所有任务才共同获胜，任何任务失败都要重试。",
        "en": "The crew wins together only by completing every mission task."
      },
      "turn": {
        "zh": "轮到你时领取任务或打出一张牌，出牌时必须跟随领出花色。",
        "en": "On your turn, choose a task or play one card while following the led suit."
      },
      "key": {
        "zh": "只用允许的通讯传递手牌信息，让指定队员赢到正确的牌或墩。",
        "en": "Use only permitted communication to help the right player win the required cards and tricks."
      }
    },
    "rules": {
      "en": "<h3>Missions and editions</h3><p>Choose edition 1 or 2 in Room Controls. After everyone is ready, the host selects a campaign mission or custom tasks, then starts the mission. Restart opens a confirmed mission selection without changing the room or seats. Edition 1 has 50 missions. Edition 2 has 32 missions and 96 task cards.</p><h3>Cards and tricks</h3><p>Four colored suits have values 1–9. Rockets(🚀) in edition 1 and submarines(⚓) in edition 2 are trumps 1–4. The player with trump 4 is the captain(👑) and leads the first trick. Follow suit if possible. Otherwise play any card. The highest trump wins, or the highest led-suit card when there is no trump. The winner takes the trick and leads next. With three seats, one surplus card is not played.</p><h3>Tasks</h3><p>Players normally choose one task at a time, starting with the captain. Edition 1 requires the assigned player to win a specific card. Numbered markers specify completion positions, arrows specify relative order, and Ω must finish last. Edition 2 draws tasks to the exact difficulty for the seat count. Tasks can concern cards, tricks, comparisons, sequences or predictions. Passing during assignment is allowed only when edition 2 initially has fewer tasks than seats. Captain-comparison tasks cannot be assigned to the captain. Special missions provide their own assignment controls.</p><h3>Communication</h3><p>After assignment and between tricks, a player can normally reveal one colored card and mark it as currently highest(↑), lowest(↓), or only(＝) in that suit. A single card must use Only. Trumps cannot be communicated. The card stays in hand, and its marker is not updated later. Hidden communication omits the marker. Shared communication uses a common remaining allowance. Private predictions stay private. Do not freely discuss your hand.</p><h3>Two-player helper</h3><p>Two humans use a third helper seat, JARVIS or Tonoja. Seven columns contain a face-down card under a face-up card. The captain chooses tasks and plays for the helper using only visible cards. The lower card is revealed after the entire trick. The helper cannot communicate. Trump 4 belongs to a human, and task difficulty uses three seats.</p><h3>Distress and review</h3><p>Before communication and play, the crew may unanimously agree to exchange one non-trump card in one direction. The captain selects an exposed helper card. A mission attempt allows one distress exchange. Its marker remains on retries and adds one to the successful attempt count. Some edition 1 five-player missions allow task reassignment. Every trick and mission pauses until all human players confirm. Failed attempts reshuffle hands and tasks. Missions using real-time constraints use the documented untimed alternatives.</p><h3>Controls and privacy</h3><p>Select a card and choose Play. Empty space or Escape cancels selection. Help contains rules, while Explain describes a highlighted element without playing it. Hover, focus, or tap informational icons for a short tooltip. Disconnected players must reconnect to confirm reviews. Bots use only their hands and public information and are practice partners rather than optimal teammates.</p>"
    }
  });
})();
