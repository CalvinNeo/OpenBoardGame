(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "semantic_guess",
    "title": {
      "zh": "词语雷达",
      "en": "Semantic Guess"
    },
    "basic": {
      "win": {
        "zh": "准确猜中同一个暗词即获胜，所有人 Pass 则公开答案。",
        "en": "Win by guessing the exact shared secret word, or reveal it when everyone passes."
      },
      "turn": {
        "zh": "输入一个词并提交 Guess，或选择 Pass，也可按规则进入立直。",
        "en": "Submit a word with Guess, choose Pass, or enter the round’s riichi mode."
      },
      "key": {
        "zh": "把相似度当成语义线索而非概率，逐步寻找与暗词相同的词。",
        "en": "Treat similarity as a semantic clue rather than a probability of correctness."
      }
    },
    "rules": {
      "en": "<h3>Words and scores</h3><p>One to ten players take turns, including solo play. Cosine similarity measures semantic distance, not completion or win probability. Values around twenty to thirty percent are common. Optional balanced proximity remaps reference scores into percentiles but changes neither raw similarity nor exact-match detection. A guess is correct only when the word is identical and its score is one hundred percent.</p><h3>Starting clues and preparation</h3><p>Room Controls can enable starting clues before play. The system scans up to one thousand candidates, preferring positive similarities from fifty to sixty-five percent. If fewer than two exist, it considers higher scores, then lower ones. Starting clues remain public, including during riichi, and do not count as guesses. Preparation progress appears on the board and resumes after reconnect.</p><h3>Turns and ending</h3><p>Type a word and use Guess or Enter. Choose Pass to stop trying. Riichi lasts to the end of the round and cannot be cancelled, hiding words from the affected players while retaining scores. A correct guess or every player passing reveals the answer to everyone. Restart in Room Controls keeps the room options.</p>"
    }
  });
})();
