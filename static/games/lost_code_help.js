(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "lost_code",
    "title": {
      "zh": "迷失代码",
      "en": "The Lost Code"
    },
    "basic": {
      "win": {
        "zh": "通过猜中自己的隐藏密码和每轮总和范围，获得最高分。",
        "en": "Score the most by estimating your own hidden code and each round’s sum."
      },
      "turn": {
        "zh": "观察三枚符号骰，选择总和区间并按轮次更新公开线索。",
        "en": "Read the three symbol dice, choose a sum interval, and update the public clues."
      },
      "key": {
        "zh": "利用其他人的可见数值与自己的历史信息缩小隐藏石头范围。",
        "en": "Combine visible opposing values with your history to narrow your hidden stones."
      }
    },
    "rules": {
      "en": "<h3>Symbols and what you guess</h3><p>Symbols are blue bird(🐦🔵), yellow jaguar(🐆🟡), purple chameleon(🦎🟣), green snake(🐍🟢), pink human(🧍🩷), and red bear(🐻🔴). Each enabled symbol has one hidden stone in your log. Each round, add your values for the three rolled symbols, counting repeats. At the end, guess each exact symbol value.</p><h3>Modes and information</h3><p>Standard uses six symbols with values 0–7. Intro omits the bear and uses five symbols with values 0–7. X-Race uses six symbols with values 0–8. Standard and Intro allow the roller to change one die before guesses. Other players’ logs, revealed discarded stones and previous outcomes provide information. Your own values stay hidden.</p><h3>Wheels and points</h3><p>Wheels W1–W7 cover 1, 2, 3, 4, 5, 7 or 10 consecutive sums, awarding 5, 4, 3, 3, 2, 2 or 1 points for a correct interval. Choose a wheel, then an interval center, then submit. Wider intervals are safer but score less. At final scoring, guess one to three distinct values per symbol. A correct guess scores 5, 2 or 1 depending on how many values you chose, while a miss costs 2.</p><h3>Expansions and controls</h3><p>Deadly Shortcut(⚡) locks a symbol’s final guess. Curse of the Temple(🗿) changes scoring as described by the active curse. Use the Clues drawer on a phone to read logs. Help language does not change the room mode. Hover or tap icons for short meanings, use Explain for controls, and Escape closes dialogs.</p>"
    }
  });
})();
