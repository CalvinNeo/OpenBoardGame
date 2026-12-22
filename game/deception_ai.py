"""Practice bots using only the requesting player's filtered view."""

import random
from typing import Dict, List, Optional, Tuple
from game.deception_data import CARDS_BY_ID, TILES_BY_ID

# Built-in bots speak once per phase in these phases. The lines are rule-based
# (tag matching over the bot's own view); they do not read the discussion.
SPEECH_PHASES = ('discussion', 'presentation', 'reversal')


def _tags(means_id: str, clue_id: str) -> set:
    return set(CARDS_BY_ID[means_id]['tags'] + CARDS_BY_ID[clue_id]['tags'])


def _best_option(tile: Dict, solution: Dict) -> int:
    tags = set(CARDS_BY_ID[solution['means_id']]['tags']) if tile['id'] == 'cause' else _tags(solution['means_id'], solution['clue_id'])
    return max(range(6), key=lambda i: len(tags & set(TILES_BY_ID[tile['id']]['options'][i]['tags'])))


def _marked_match(tile: Dict, means_id: str, tags: set) -> bool:
    """Whether a marked scene tile fits this means (cause tile) or this pair."""
    if tile.get('marker') is None:
        return False
    wanted = set(CARDS_BY_ID[means_id]['tags']) if tile['id'] == 'cause' else tags
    return bool(wanted & set(TILES_BY_ID[tile['id']]['options'][tile['marker']]['tags']))


def _pair_score(view: Dict, means_id: str, clue_id: str) -> int:
    tags = _tags(means_id, clue_id)
    score = 0
    for tile in view['scenes']:
        if _marked_match(tile, means_id, tags):
            score += 4 if tile['id'] == 'cause' else 1
    return score


def _pair_reason(view: Dict, means_id: str, clue_id: str) -> str:
    """One marked scene tile that fits this pair, quoted for the discussion."""
    tags = _tags(means_id, clue_id)
    for tile in view['scenes']:
        if _marked_match(tile, means_id, tags):
            return f"{tile['zh']}标了「{tile['options'][tile['marker']]['zh']}」"
    return ''


def _pair_candidates(view: Dict, own: Dict, *, avoid_solution: bool) -> List[Tuple[int, Tuple[str, str, str]]]:
    """(score, (player_id, means_id, clue_id)) for every pair this seat may name."""
    suspects = own.get('suspects')
    solution = own.get('solution')
    allies = set(own.get('allies') or [])
    culprit = own.get('role') in ('murderer', 'accomplice')
    guilty = ((solution['player_id'], solution['means_id'], solution['clue_id'])
              if solution else None)
    attempted = {(item['target_id'], item['means_id'], item['clue_id'])
                 for item in view['accusations']}
    options = []
    for player in view['players']:
        pid = player['player_id']
        if pid in (view['you'], view['forensic_id']):
            continue
        if suspects and pid not in suspects:
            continue
        if culprit and pid in allies:
            continue
        for means in player['means']:
            for clue in player['clues']:
                key = (pid, means['id'], clue['id'])
                if key in attempted or (avoid_solution and key == guilty):
                    continue
                options.append((_pair_score(view, means['id'], clue['id']), key))
    return options


def _best_pair(options: List[Tuple[int, Tuple[str, str, str]]], *, spread: bool = False) -> Tuple[str, str, str]:
    """Best-scoring pair (random among ties); ``spread`` also allows the next tier."""
    scores = sorted({value[0] for value in options}, reverse=True)
    allowed = set(scores[:2]) if spread and len(scores) > 1 else {scores[0]}
    return random.choice([key for value, key in options if value in allowed])


_TALK_TEMPLATES = (
    "我倾向 {target} 的 {means} ＋ {clue}，{reason}对得上。",
    "从目前的标记看，{target} 面前的 {means} 和 {clue} 最可疑（{reason}）。",
    "{reason}，所以我怀疑 {target} 的 {means} ＋ {clue}。",
)
_BLUFF_TEMPLATES = (
    "别被带偏了，{reason}，更像是 {target} 的 {means} ＋ {clue}。",
    "我觉得答案不在大家想的方向，{target} 的 {means} ＋ {clue} 才符合{reason}。",
    "{reason}，我投 {target} 的 {means} ＋ {clue} 一票。",
)
_REVERSAL_TEMPLATES = (
    "从刚才的发言看，{name} 最像目击者。",
    "我注意到 {name} 一直在带节奏，很可能是目击者。",
    "{name} 的反应不太对，我怀疑是目击者。",
)


def _has_spoken(view: Dict, phase: str) -> bool:
    return any(item.get('type') == 'message' and item.get('player_id') == view['you']
               and item.get('round') == view['round'] and item.get('phase') == phase
               for item in view.get('history') or [])


def _speech(view: Dict) -> Optional[str]:
    """One rule-based line from this seat's own view, or None to stay quiet."""
    own = view['private']
    variant = (sum(ord(ch) for ch in str(view['you'])) + int(view['round'] or 0)) % 3
    if view.get('phase') == 'reversal':
        allies = set(own.get('allies') or [])
        names = [player['name'] for player in view['players']
                 if player['player_id'] not in allies and player['player_id'] != view['forensic_id']]
        if not names:
            return None
        return _REVERSAL_TEMPLATES[variant].format(name=random.choice(names))
    culprit = own.get('role') in ('murderer', 'accomplice')
    options = _pair_candidates(view, own, avoid_solution=culprit)
    if not options:
        return None
    pid, means_id, clue_id = _best_pair(options, spread=culprit)
    player = next(item for item in view['players'] if item['player_id'] == pid)
    means = next(card for card in player['means'] if card['id'] == means_id)
    clue = next(card for card in player['clues'] if card['id'] == clue_id)
    reason = _pair_reason(view, means_id, clue_id) or '综合几块场景板的标记'
    templates = _BLUFF_TEMPLATES if culprit else _TALK_TEMPLATES
    return templates[variant].format(
        target=player['name'], means=means['zh'], clue=clue['zh'], reason=reason)


def choose_action(view: Dict) -> Optional[Dict]:
    legal, own = view['legal_actions'], view['private']
    if not legal or not own:
        return None
    base = {'case_token': view['case_token'], 'round': view['round']}
    def move(kind, **fields):
        return {**base, 'type': kind, **fields}
    if 'choose_crime' in legal:
        hand = next(p for p in view['players'] if p['player_id'] == view['you'])
        return move('choose_crime', means_id=random.choice(hand['means'])['id'], clue_id=random.choice(hand['clues'])['id'])
    if 'choose_location' in legal:
        tags = _tags(own['solution']['means_id'], own['solution']['clue_id'])
        tile = max(view['locations'], key=lambda t: max(len(tags & set(o['tags'])) for o in TILES_BY_ID[t['id']]['options']))
        return move('choose_location', tile_id=tile['id'])
    if 'place_marker' in legal:
        tile = next(tile for tile in view['scenes'] if tile['marker'] is None)
        return move('place_marker', tile_id=tile['id'], option=_best_option(tile, own['solution']))
    if 'replace_scene' in legal:
        tile = view['replacement']
        candidates = [t for t in view['scenes'] if not t['fixed']]
        # Replace the least informative existing scene according to this bot's legal knowledge.
        tags = _tags(own['solution']['means_id'], own['solution']['clue_id'])
        old = min(candidates, key=lambda t: len(tags & set(TILES_BY_ID[t['id']]['options'][t['marker']]['tags'])))
        return move('replace_scene', tile_id=tile['id'], replace_id=old['id'], option=_best_option(tile, own['solution']))
    if 'start_presentations' in legal:
        return move('start_presentations')
    phase = view.get('phase')
    if phase in SPEECH_PHASES and 'discuss' in legal and not _has_spoken(view, phase):
        text = _speech(view)
        if text:
            return move('discuss', text=text)
    if 'identify_witness' in legal:
        candidates = [p['player_id'] for p in view['players'] if p['player_id'] not in own['allies'] and p['player_id'] != view['forensic_id']]
        return move('identify_witness', target_id=random.choice(candidates))
    if 'next_round' in legal:
        return move('next_round')
    if 'end_presentation' not in legal:
        return None
    if 'accuse' in legal and view['round'] >= 2:
        options = _pair_candidates(view, own, avoid_solution=False)
        if options:
            pid, means, clue = _best_pair(options)
            return move('accuse', target_id=pid, means_id=means, clue_id=clue)
    return move('end_presentation')
