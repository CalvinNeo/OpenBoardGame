(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "fake_artist",
    "title": {
      "zh": "伪装艺术",
      "en": "A Fake Artist Goes to New York"
    },
    "basic": {
      "win": {
        "zh": "真艺术家要投中伪装艺术家，伪装艺术家则要隐藏身份或猜中词语。",
        "en": "Artists try to identify the fake, while the fake tries to escape or guess the secret word."
      },
      "turn": {
        "zh": "按顺序在公共画布画一笔，再共同投票找出不知道词语的人。",
        "en": "Take turns adding one stroke to a shared drawing and then vote for the fake."
      },
      "key": {
        "zh": "既要证明自己知道词语，又不能让伪装艺术家轻易猜到答案。",
        "en": "Show that you know the word without making the answer obvious to the fake."
      }
    },
    "rules": {
      "en": "<h3>Roles and drawing</h3><p>Every player chooses a distinct brush color. Each round has one randomly selected fake artist, different from the previous round. Real artists see both category and word, while the fake sees only the category. Players take turns drawing one continuous stroke on the common canvas.</p><h3>Voting and winning</h3><p>After drawing, everyone votes for the suspected fake. If the fake is not caught, the fake wins. If caught, the fake has a final chance to guess the secret word. A correct guess rescues the fake, otherwise the real artists win. Follow the displayed voting and guessing prompts.</p><h3>Controls</h3><p>Draw only during your turn. Use the review and next-round controls after results appear. Help explains the flow, and Explain describes a control without drawing or voting. Escape closes dialogs.</p>"
    }
  });
})();
