(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "mind_the_lines",
    "title": {
      "zh": "出神入画",
      "en": "Mind the Lines"
    },
    "basic": {
      "win": {
        "zh": "四轮结束时全队累计错误(❌)不超过玩家人数即获胜。",
        "en": "The group wins if its total errors(❌) after four rounds do not exceed the player count."
      },
      "turn": {
        "zh": "秘密阅读词语后沿画板(✏️)已有线段描画，再轮流排除无人画出的词。",
        "en": "Read your secret words, trace existing board lines, and then take turns eliminating undrawn words."
      },
      "key": {
        "zh": "从有限线条中表达词义，且不要误排其他人真正画出的词。",
        "en": "Make your words recognizable without eliminating a word that someone really drew."
      }
    },
    "rules": {
      "en": "<h3>Four phases</h3><p>In a 4–8 player game each player receives one secret word. With 2–3 players each receives two. Everyone presses Ready before drawing starts. Trace the supplied lines for two minutes, without writing letters, numbers, extra words or giving verbal or gestural hints. Two words share one board without separate labels. Then drawings appear with the real words and an equal number of decoys. Players take turns eliminating one suspected decoy. With 2–3 players there are two elimination circuits. Results remain hidden until all choices are complete.</p><h3>Winning and round review</h3><p>Each real word mistakenly eliminated adds one error(❌). The group loses immediately if cumulative errors exceed the player count. After four rounds, errors equal to the player count still win. Unselected decoys add no penalty. Every player confirms Next Round. Boards pass clockwise and the starting player rotates.</p><h3>Drawing and saving</h3><p>Drag with a mouse or one finger to trace fixed-width line segments. Eraser removes segments and Undo(↶) reverses the last operation. Flip(↔) clears the current face but can immediately be undone. Rotate(↻) rotates both board and drawing by 90 degrees. Zoom(🔍), pinch and pan affect only your own display. At 1× the whole board is visible. Drawings save automatically, but refresh does not preserve undo history. Submit locks your drawing. A timeout uses the last saved drawing, and all submissions can end drawing early. Disconnecting does not pause the timer.</p><h3>Digital options</h3><p>Two minutes is standard. Three minutes and Untimed are online practice options. Easy and Hard use original bilingual word lists. Boards are procedurally generated, not copied commercial artwork. Practice bots have limited drawing recognition.</p><h3>Controls and information</h3><p>Open a drawing to enlarge it. Select a word, then Eliminate or Cancel. Empty space and Escape cancel an unsubmitted choice. Each seat confirms reviews individually. Spectators cannot see private words or unsubmitted drawings. Explain blocks game actions while showing descriptions, including disabled controls. Hover, focus, or a phone tap shows informational tooltips for three seconds.</p>"
    }
  });
})();
