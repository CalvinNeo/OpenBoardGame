'''Wingspan (展翅翱翔): base game plus the European and Oceania expansions.

The module follows the same contract as the other games in this repository:
a class with init_game / get_legal_actions / apply_action / get_public_view /
bot_move plus serialize / deserialize.  All state is plain JSON data.

Card data lives in game/assets/wingspan/ (birds.json, powers.json, bonus.json,
goals.json); this file holds the rules engine, the bird-power interpreter and
the bot.
'''
from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

ASSETS = Path(__file__).resolve().parent / 'assets' / 'wingspan'

HABITATS = ('forest', 'grassland', 'wetland')
FOODS = ('invertebrate', 'seed', 'fish', 'fruit', 'rodent')
NECTAR = 'nectar'
ALL_FOODS = FOODS + (NECTAR,)
COLS = 5
EGG_COST = (0, 1, 1, 2, 2)
GREEN_GOAL_POINTS = ((4, 1, 0, 0), (5, 2, 1, 0), (6, 3, 2, 0), (7, 4, 3, 0))
NECTAR_POINTS = (5, 2, 0, 0, 0)
BASE_DIE = ('invertebrate', 'seed', 'fish', 'fruit', 'rodent', 'seed/invertebrate')
# The Oceania rulebook does not print the per-die faces; the Flock rules describe
# the set as three regular dice and two nectar dice, which is what we model.
NECTAR_DIE = ('nectar', 'nectar/seed', 'nectar/fruit', 'seed', 'invertebrate', 'rodent')

# Slot values per habitat (index 0 = no bird in the row, index 5 = row full).
# bonus = how many optional conversions the space allows (0, 1 or 2).
MATS = {
    'base': {
        'forest': {'amount': (1, 1, 2, 2, 3, 3), 'bonus': (0, 1, 0, 1, 0, 1), 'kind': 'card_food', 'reset': (0, 0, 0, 0, 0, 0)},
        'grassland': {'amount': (2, 2, 3, 3, 4, 4), 'bonus': (0, 1, 0, 1, 0, 1), 'kind': 'food_egg', 'reset': (0, 0, 0, 0, 0, 0)},
        'wetland': {'amount': (1, 1, 2, 2, 3, 3), 'bonus': (0, 1, 0, 1, 0, 1), 'kind': 'egg_card', 'reset': (0, 0, 0, 0, 0, 0)},
    },
    'oceania': {
        'forest': {'amount': (1, 2, 2, 2, 3, 4), 'bonus': (1, 0, 1, 1, 1, 0), 'kind': 'card_food', 'reset': (0, 1, 0, 1, 0, 0)},
        'grassland': {'amount': (1, 2, 2, 2, 3, 4), 'bonus': (1, 0, 1, 2, 1, 0), 'kind': 'card_or_food_egg', 'reset': (0, 0, 0, 0, 0, 0)},
        'wetland': {'amount': (1, 2, 2, 2, 3, 4), 'bonus': (1, 0, 1, 1, 1, 0), 'kind': 'egg_or_nectar_card', 'reset': (0, 1, 0, 1, 0, 0)},
    },
}

CONFIG_SCHEMA = {
    'type': 'object',
    'properties': {
        'seed': {'type': 'integer'},
        'sets': {
            'type': 'object',
            'properties': {'base': {'type': 'boolean'}, 'europe': {'type': 'boolean'}, 'oceania': {'type': 'boolean'}},
            'additionalProperties': False,
        },
        'goal_board': {'enum': ['green', 'blue']},
        'mat': {'enum': ['auto', 'base', 'oceania']},
    },
    'additionalProperties': False,
}

ACTION_SCHEMA = {
    'type': 'object',
    'properties': {
        'type': {'enum': ['setup', 'action', 'resolve', 'next_round', 'confirm_end']},
        'step': {'type': 'integer'},
    },
    'required': ['type', 'step'],
    'additionalProperties': True,
}


def _read_json(name: str) -> Any:
    return json.loads((ASSETS / name).read_text())


def _ops_need_confirm(ops: List[Dict]) -> bool:
    safe = {'gain_food', 'lay_eggs', 'draw', 'cache_food', 'if', 'all_players', 'gain_all_feeder',
            'gain_feeder_each_type', 'reset_feeder', 'reset_tray', 'count_double_goal', 'trigger'}
    for op in ops:
        name = op.get('op')
        if name not in safe:
            return True
        if op.get('optional') or op.get('upto'):
            return True
        if name == 'tuck' and op.get('src') in ('hand', 'tray'):
            return True
        if name == 'draw' and (op.get('discard_end_of_turn') or op.get('give_rest')):
            return True
        if name == 'if' and (_ops_need_confirm(op.get('then', [])) or _ops_need_confirm(op.get('else', []))):
            return True
        if name == 'all_players' and _ops_need_confirm(op.get('ops', [])):
            return True
    return False


def _load_birds() -> Dict[str, Dict]:
    raw = _read_json('birds.json')
    powers = _read_json('powers.json')
    out = {}
    for bird in raw:
        entry = dict(bird)
        power = powers.get(bird['id'], {})
        entry['ops'] = power.get('ops', [])
        entry['flags'] = power.get('flags', {})
        if not entry.get('power_zh'):
            entry['power_zh'] = power.get('zh', '')
        entry['needs_confirm'] = bool(entry['ops']) and _ops_need_confirm(entry['ops'])
        out[entry['id']] = entry
    return out


BIRDS: Dict[str, Dict] = _load_birds()
BONUS: Dict[str, Dict] = {card['id']: card for card in _read_json('bonus.json')}
_GOALS = _read_json('goals.json')
GOAL_SIDES: Dict[str, Dict] = _GOALS['sides']
GOAL_TILES: List[Dict] = _GOALS['tiles']
BIRD_GOAL_TYPES = {'birds_in', 'nest_birds_with_eggs', 'total_birds', 'birds_in_one_row',
                   'birds_with_no_eggs', 'birds_worth', 'birds_with_tucked', 'power_color', 'beak'}


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------
def _rng(state: Dict) -> random.Random:
    rng = random.Random()
    saved = state['rng']
    rng.setstate((saved[0], tuple(saved[1]), saved[2]))
    return rng


def _save_rng(state: Dict, rng: random.Random) -> None:
    raw = rng.getstate()
    state['rng'] = [raw[0], list(raw[1]), raw[2]]


def _bird(bid: str) -> Dict:
    return BIRDS[bid]


def _player(state: Dict, pid: str) -> Dict:
    return state['players'][pid]


def _row_slots(player: Dict, hab: str) -> List[Dict]:
    out = []
    for col, uid in enumerate(player['board'][hab]):
        if uid is None:
            continue
        slot = player['slots'][uid]
        if slot['col'] == col:
            out.append(slot)
    return out


def _all_slots(player: Dict) -> List[Dict]:
    out = []
    for hab in HABITATS:
        out.extend(_row_slots(player, hab))
    return out


def _slot_at(player: Dict, hab: str, col: int) -> Optional[Dict]:
    uid = player['board'][hab][col]
    return player['slots'].get(uid) if uid is not None else None


def _bird_count(player: Dict, hab: str) -> int:
    return len(_row_slots(player, hab))


def _first_empty_col(player: Dict, hab: str) -> Optional[int]:
    for col in range(COLS):
        if player['board'][hab][col] is None:
            return col
    return None


def _empty_cols(player: Dict, hab: str) -> List[int]:
    return [col for col in range(COLS) if player['board'][hab][col] is None]


def _egg_room(slot: Dict) -> int:
    return max(0, _bird(slot['bird'])['eggs'] - slot['eggs'])


def _eggs_in(player: Dict, hab: Optional[str] = None) -> int:
    slots = _row_slots(player, hab) if hab else _all_slots(player)
    return sum(slot['eggs'] for slot in slots)


def _empty_food() -> Dict[str, int]:
    return {food: 0 for food in ALL_FOODS}


def _add_food(player: Dict, food: str, count: int = 1) -> None:
    player['food'][food] = player['food'].get(food, 0) + count


def _food_total(player: Dict) -> int:
    return sum(player['food'].values())


def _food_symbols(bird: Dict) -> List[str]:
    symbols = []
    for food, count in bird['food']['fixed'].items():
        symbols.extend([food] * count)
    symbols.extend(bird['food']['choice'])
    return symbols


def _food_cost_total(bird: Dict) -> int:
    return sum(bird['food']['fixed'].values()) + (1 if bird['food']['choice'] else 0)


def _power_color(bird: Dict) -> str:
    return bird['power_color'] or 'white'


def _nest_match(bird: Dict, nest: str) -> bool:
    return bird['nest'] == nest or bird['nest'] == 'wild'


def _face_foods(face: str) -> List[str]:
    return face.split('/')


# ---------------------------------------------------------------------------
# deck, tray, bonus deck, birdfeeder
# ---------------------------------------------------------------------------
def _draw_from_deck(state: Dict, count: int = 1) -> List[str]:
    out = []
    for _ in range(count):
        if not state['deck']:
            if not state['discard']:
                break
            rng = _rng(state)
            state['deck'] = list(state['discard'])
            state['discard'] = []
            rng.shuffle(state['deck'])
            _save_rng(state, rng)
        out.append(state['deck'].pop())
    return out


def _discard_card(state: Dict, bid: str) -> None:
    state['discard'].append(bid)


def _refill_tray(state: Dict) -> None:
    for index in range(3):
        if state['tray'][index] is None:
            cards = _draw_from_deck(state, 1)
            state['tray'][index] = cards[0] if cards else None


def _reset_tray(state: Dict) -> None:
    for index in range(3):
        if state['tray'][index] is not None:
            _discard_card(state, state['tray'][index])
            state['tray'][index] = None
    _refill_tray(state)


def _draw_bonus(state: Dict, count: int) -> List[str]:
    out = []
    for _ in range(count):
        if not state['bonus_deck']:
            if not state['bonus_discard']:
                break
            rng = _rng(state)
            state['bonus_deck'] = list(state['bonus_discard'])
            state['bonus_discard'] = []
            rng.shuffle(state['bonus_deck'])
            _save_rng(state, rng)
        out.append(state['bonus_deck'].pop())
    return out


def _roll_feeder(state: Dict) -> None:
    rng = _rng(state)
    state['feeder'] = [rng.choice(faces) for faces in state['dice']]
    _save_rng(state, rng)


def _feeder_same_face(state: Dict) -> bool:
    return bool(state['feeder']) and len(set(state['feeder'])) == 1


def _ensure_feeder(state: Dict) -> None:
    if not state['feeder']:
        _roll_feeder(state)


def _dice_outside(state: Dict) -> int:
    return max(0, 5 - len(state['feeder']))


# ---------------------------------------------------------------------------
# bonus cards
# ---------------------------------------------------------------------------
def _bonus_match(slot: Dict, player: Dict, spec: str) -> bool:
    bird = _bird(slot['bird'])
    if spec == 'flocking':
        return bool(bird['flocking'])
    if spec == 'predator':
        return bool(bird['predator'])
    if spec == 'multi_habitat':
        return len(bird['habitats']) > 1
    kind, _, arg = spec.partition(':')
    if kind == 'tag':
        return arg in bird['bonus']
    if kind == 'food':
        return arg in _food_symbols(bird)
    if kind == 'only':
        return set(_food_symbols(bird)) == {arg}
    if kind == 'nest':
        return _nest_match(bird, arg)
    if kind == 'wingspan_gt':
        return bird['wingspan'] is None or bird['wingspan'] > int(arg)
    if kind == 'wingspan_lte':
        return bird['wingspan'] is None or bird['wingspan'] <= int(arg)
    if kind == 'points_lt':
        return bird['points'] < int(arg)
    if kind == 'only_habitat':
        return bird['habitats'] == [arg]
    if kind == 'food_total':
        return _food_cost_total(bird) == int(arg)
    if kind == 'eggs_gte':
        return slot['eggs'] >= int(arg)
    if kind == 'tucked_gte':
        return slot['tucked'] >= int(arg)
    return False


def _tier_points(tiers: List[List[int]], count: int) -> int:
    best = 0
    for low, high, points in tiers:
        if low <= count <= high:
            best = max(best, points)
    return best


def _monotonic_len(spans: List[Optional[int]], sign: int) -> int:
    best = 0
    for start in range(len(spans)):
        for end in range(start, len(spans)):
            seq = [value for value in spans[start:end + 1] if value is not None]
            ordered = all((seq[i] <= seq[i + 1] if sign > 0 else seq[i] >= seq[i + 1])
                          for i in range(len(seq) - 1))
            if ordered:
                best = max(best, end - start + 1)
    return best


def _mechanical_sets(player: Dict) -> int:
    counts = {'bowl': 0, 'cavity': 0, 'ground': 0, 'platform': 0}
    wild = 0
    for slot in _all_slots(player):
        nest = _bird(slot['bird'])['nest']
        if nest in counts:
            counts[nest] += 1
        elif nest == 'wild':
            wild += 1
    sets = 0
    while True:
        need = sum(max(0, sets + 1 - counts[nest]) for nest in counts)
        if need <= wild:
            sets += 1
        else:
            break
    return sets


def _site_selection(player: Dict) -> int:
    total = 0
    for col in range(COLS):
        nests = []
        wild = 0
        for hab in HABITATS:
            slot = _slot_at(player, hab, col)
            if slot is None:
                continue
            nest = _bird(slot['bird'])['nest']
            if nest == 'wild':
                wild += 1
            elif nest != 'none':
                nests.append(nest)
        best = max((nests.count(nest) + wild for nest in set(nests)), default=0)
        if best >= 3:
            total += 3
        elif best == 2:
            total += 1
    return total


def _behaviorist(player: Dict) -> int:
    columns = 0
    for col in range(COLS):
        colors = set()
        for hab in HABITATS:
            slot = _slot_at(player, hab, col)
            if slot is not None:
                colors.add(_power_color(_bird(slot['bird'])))
        if len(colors) >= 3:
            columns += 1
    return columns


def _ethologist(player: Dict) -> int:
    best = 0
    for hab in HABITATS:
        colors = {_power_color(_bird(slot['bird'])) for slot in _row_slots(player, hab)}
        best = max(best, len(colors))
    return best


def score_bonus(state: Dict, pid: str, bonus_id: str) -> int:
    player = state['players'][pid]
    spec = BONUS[bonus_id]['scoring']
    special = spec.get('special')
    if special == 'ecologist':
        return min(_bird_count(player, hab) for hab in HABITATS) * spec['per']
    if special == 'behaviorist':
        return _behaviorist(player) * spec['per_column']
    if special == 'ethologist':
        return _ethologist(player) * spec['per_color']
    if special == 'data_analyst':
        spans = [_bird(slot['bird'])['wingspan'] for slot in _row_slots(player, spec['habitat'])]
        length = max(_monotonic_len(spans, 1), _monotonic_len(spans, -1))
        return _tier_points(spec['tiers'], length)
    if special == 'mechanical_engineer':
        return _tier_points(spec['tiers'], _mechanical_sets(player))
    if special == 'site_selection':
        return _site_selection(player)
    if spec.get('count') == 'hand':
        count = len(player['hand'])
    else:
        count = sum(1 for slot in _all_slots(player) if _bonus_match(slot, player, spec['count']))
    if 'per' in spec:
        return count * spec['per']
    return _tier_points(spec['tiers'], count)


# ---------------------------------------------------------------------------
# end-of-round goals
# ---------------------------------------------------------------------------
def goal_count(state: Dict, pid: str, goal_id: str) -> int:
    rule = GOAL_SIDES[goal_id]['rule']
    player = state['players'][pid]
    kind = rule['type']
    slots = _all_slots(player)

    def weight(slot: Dict) -> int:
        return 2 if slot.get('double') and kind in BIRD_GOAL_TYPES else 1

    if kind == 'birds_in':
        return sum(weight(slot) for slot in _row_slots(player, rule['habitat']))
    if kind == 'eggs_in':
        return _eggs_in(player, rule['habitat'])
    if kind == 'nest_birds_with_eggs':
        return sum(weight(slot) for slot in slots
                   if slot['eggs'] > 0 and _nest_match(_bird(slot['bird']), rule['nest']))
    if kind == 'eggs_in_nest':
        return sum(slot['eggs'] for slot in slots if _nest_match(_bird(slot['bird']), rule['nest']))
    if kind == 'egg_sets':
        return min(_eggs_in(player, hab) for hab in HABITATS)
    if kind == 'total_birds':
        return sum(weight(slot) for slot in slots)
    if kind == 'birds_in_one_row':
        return max(sum(weight(slot) for slot in _row_slots(player, hab)) for hab in HABITATS)
    if kind == 'filled_columns':
        count = 0
        for col in range(COLS):
            if all(_slot_at(player, hab, col) is not None for hab in HABITATS):
                count += 1
        return count
    if kind == 'birds_with_no_eggs':
        return sum(weight(slot) for slot in slots if slot['eggs'] == 0)
    if kind == 'birds_worth':
        if 'gt' in rule:
            return sum(weight(slot) for slot in slots if _bird(slot['bird'])['points'] > rule['gt'])
        return sum(weight(slot) for slot in slots if _bird(slot['bird'])['points'] <= rule['lte'])
    if kind == 'birds_with_tucked':
        return sum(weight(slot) for slot in slots if slot['tucked'] > 0)
    if kind == 'food_cost_of_birds':
        return sum(_food_cost_total(_bird(slot['bird'])) for slot in slots)
    if kind == 'cards_in_hand':
        return len(player['hand'])
    if kind == 'food_in_supply':
        return _food_total(player)
    if kind == 'power_color':
        if rule['color'] == 'white':
            return sum(weight(slot) for slot in slots if _power_color(_bird(slot['bird'])) == 'white')
        return sum(weight(slot) for slot in slots if _bird(slot['bird'])['power_color'] == rule['color'])
    if kind == 'cubes_on_play_bird':
        return player['cubes_on_play']
    if kind == 'beak':
        wanted = ('L', 'LR') if rule['direction'] == 'left' else ('R', 'LR')
        return sum(weight(slot) for slot in slots if _bird(slot['bird'])['facing'] in wanted)
    if kind == 'food_symbols':
        wanted = set(rule['foods'])
        return sum(1 for slot in slots for food in _food_symbols(_bird(slot['bird'])) if food in wanted)
    return 0


def _rank_points(values: Dict[str, int], points: Tuple[int, ...]) -> Dict[str, int]:
    padded = tuple(points) + (0,) * max(0, 6 - len(points))
    result = {pid: 0 for pid in values}
    ranked = sorted(((count, pid) for pid, count in values.items() if count > 0), key=lambda item: -item[0])
    index = 0
    while index < len(ranked):
        end = index
        while end + 1 < len(ranked) and ranked[end + 1][0] == ranked[index][0]:
            end += 1
        tied = end - index + 1
        total = sum(padded[index:index + tied])
        for pos in range(index, end + 1):
            result[ranked[pos][1]] = total // tied
        index = end + 1
    return result


def score_round_goal(state: Dict, round_no: int) -> Dict[str, Dict]:
    goal_id = state['goals'][round_no - 1]
    counts = {pid: goal_count(state, pid, goal_id) for pid in state['turn_order']}
    if state['goal_board'] == 'blue':
        points = {pid: min(5, count) for pid, count in counts.items()}
    else:
        points = _rank_points(counts, GREEN_GOAL_POINTS[round_no - 1])
    return {'goal': goal_id, 'counts': counts, 'points': points}


def score_nectar(state: Dict) -> Dict[str, Dict[str, int]]:
    out = {pid: {hab: 0 for hab in HABITATS} for pid in state['turn_order']}
    if 'oceania' not in state['sets']:
        return out
    for hab in HABITATS:
        counts = {pid: state['spent_nectar'][pid][hab] for pid in state['turn_order']}
        points = _rank_points(counts, NECTAR_POINTS)
        for pid, value in points.items():
            out[pid][hab] = value
    return out


def final_breakdown(state: Dict, pid: str) -> Dict:
    player = state['players'][pid]
    slots = _all_slots(player)
    birds = sum(_bird(slot['bird'])['points'] for slot in slots)
    bonus_rows = [{'id': bonus_id, 'points': score_bonus(state, pid, bonus_id)} for bonus_id in player['bonus']]
    bonus = sum(row['points'] for row in bonus_rows)
    goals = sum(player['goal_points'])
    eggs = sum(slot['eggs'] for slot in slots)
    cached = sum(sum(slot['cached'].values()) for slot in slots)
    tucked = sum(slot['tucked'] for slot in slots)
    nectar_rows = state.get('nectar_points', {}).get(pid, {hab: 0 for hab in HABITATS})
    nectar = sum(nectar_rows.values())
    total = birds + bonus + goals + eggs + cached + tucked + nectar
    return {'birds': birds, 'bonus': bonus, 'bonus_rows': bonus_rows, 'goals': goals,
            'goal_points': list(player['goal_points']), 'eggs': eggs, 'cached': cached,
            'tucked': tucked, 'nectar': nectar, 'nectar_rows': dict(nectar_rows),
            'total': total, 'food_left': _food_total(player)}


# ---------------------------------------------------------------------------
# frame stack and prompts
# ---------------------------------------------------------------------------
def _push_ops(state: Dict, ops: List[Dict], ctx: Dict, **overrides: Any) -> None:
    # Frames share the caller's context unless an override forces an isolated copy,
    # so results such as ctx['last'] flow back to the parent frame.
    if overrides:
        new_ctx = dict(ctx)
        new_ctx.update(overrides)
    else:
        new_ctx = ctx
    state['stack'].append({'ops': list(ops), 'pc': 0, 'ctx': new_ctx})


def _emit_trigger(state: Dict, on: str, **data: Any) -> None:
    event = {'on': on}
    event.update(data)
    state['triggers'].append(event)


def _source_slot(state: Dict, ctx: Dict) -> Optional[Dict]:
    uid = ctx.get('slot')
    if not uid:
        return None
    return _player(state, ctx['player'])['slots'].get(uid)


def _source_hab(state: Dict, ctx: Dict) -> Optional[str]:
    slot = _source_slot(state, ctx)
    return slot['hab'] if slot else None


def _ask(state: Dict, ctx: Dict, op: Dict, style: str, options: List[Dict],
         min_count: int = 0, max_count: int = 1, data: Optional[Dict] = None) -> Dict:
    state['prompt_seq'] += 1
    prompt_id = state['prompt_seq']
    slot = _source_slot(state, ctx)
    prompt = {
        'id': prompt_id,
        'player': ctx['player'],
        'style': style,
        'options': options,
        'min': min_count,
        'max': max_count,
        'data': data or {},
        'op': op.get('op'),
        'source': {'slot': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab']} if slot else None,
    }
    state['pending'].append(prompt)
    state['stack'].append({'ops': [{'op': '_apply', 'prompt': prompt_id, 'op_data': op}],
                           'pc': 0, 'ctx': ctx})
    return prompt


def _run(state: Dict) -> None:
    guard = 0
    while state['stack'] and not state['pending']:
        guard += 1
        if guard > 4000:
            state['stack'] = []
            break
        frame = state['stack'][-1]
        if frame['pc'] >= len(frame['ops']):
            state['stack'].pop()
            continue
        op = frame['ops'][frame['pc']]
        frame['pc'] += 1
        ctx = frame['ctx']
        if op.get('op') == '_apply':
            answer = state['answers'].pop(str(op['prompt']), None)
            handler = _APPLY.get(op['op_data'].get('op'))
            if handler is not None:
                handler(state, frame, op['op_data'], ctx, answer)
            continue
        handler = _OPS.get(op.get('op'))
        if handler is not None:
            handler(state, frame, op, ctx)


# ---------------------------------------------------------------------------
# expression and filter evaluation
# ---------------------------------------------------------------------------
def _wingspan_lt(bird: Dict, cm: int) -> bool:
    return bird['wingspan'] is None or bird['wingspan'] < cm


def _wingspan_gt(bird: Dict, cm: int) -> bool:
    return bird['wingspan'] is None or bird['wingspan'] > cm


def _eval_n(state: Dict, ctx: Dict, value: Any) -> int:
    if isinstance(value, int):
        return value
    if not isinstance(value, str):
        return 0
    if value == '$last':
        return int(ctx.get('last') or 0)
    if value == 'all':
        return len(state['discard'])
    if value.startswith('$last_times:'):
        return int(ctx.get('last') or 0) * int(value.split(':')[1])
    if value.startswith('$last_plus:'):
        return int(ctx.get('last') or 0) + int(value.split(':')[1])
    if value.startswith('players+'):
        return len(state['turn_order']) + int(value.split('+')[1])
    parts = value.split(':')
    player = _player(state, ctx['player'])
    if parts[0] == 'empty_slots':
        hab = _source_hab(state, ctx)
        return COLS - _bird_count(player, hab) if hab else 0
    if parts[0] == 'birds_in':
        slots = _row_slots(player, parts[1])
        if len(parts) >= 4 and parts[2] == 'wingspan_lt':
            slots = [slot for slot in slots if _wingspan_lt(_bird(slot['bird']), int(parts[3]))]
        count = len(slots)
        if len(parts) >= 3 and parts[2].startswith('per'):
            count *= int(parts[2][3:])
        return count
    if parts[0] == 'eggs_in':
        count = _eggs_in(player, parts[1])
        if len(parts) >= 3 and parts[2].startswith('per'):
            count //= int(parts[2][3:])
        return count
    if parts[0] == 'other_birds':
        nest = parts[2]
        source = _source_slot(state, ctx)
        return sum(1 for slot in _all_slots(player)
                   if _nest_match(_bird(slot['bird']), nest) and (source is None or slot['uid'] != source['uid']))
    if parts[0] == 'cubes_on':
        target = ctx.get('target')
        hab = ctx.get('target_habitat')
        if not target or not hab:
            return 0
        return _player(state, target)['row_cubes'].get(hab, 0)
    if parts[0] == 'predators_of':
        target = ctx.get('target')
        if not target:
            return 0
        return sum(1 for slot in _all_slots(_player(state, target)) if _bird(slot['bird'])['predator'])
    return 0


def _eval_cond(state: Dict, ctx: Dict, cond: Dict) -> bool:
    kind = cond.get('type')
    player = _player(state, ctx['player'])
    if kind == 'last_at_least':
        return int(ctx.get('last') or 0) >= int(cond['n'])
    if kind == 'rightmost':
        slot = _source_slot(state, ctx)
        if slot is None:
            return False
        cols = [other['col'] for other in _row_slots(player, slot['hab'])]
        return bool(cols) and slot['col'] == max(cols)
    if kind == 'neighbor_has_food':
        order = state['turn_order']
        if len(order) < 2:
            return False
        index = order.index(ctx['player'])
        neighbors = []
        if 'left' in cond['side']:
            neighbors.append(order[(index - 1) % len(order)])
        if 'right' in cond['side']:
            neighbors.append(order[(index + 1) % len(order)])
        return any(_player(state, pid)['food'].get(cond['food'], 0) > 0
                   for pid in set(neighbors) if pid != ctx['player'])
    if kind == 'used_action_types':
        return len(set(player['actions_used'])) >= int(cond['n'])
    return False


def _matching_slots(state: Dict, ctx: Dict, flt: Dict) -> List[Dict]:
    player = _player(state, ctx['player'])
    source = _source_slot(state, ctx)
    out = []
    for slot in _all_slots(player):
        bird = _bird(slot['bird'])
        if flt.get('habitat'):
            hab = flt['habitat']
            if hab == 'this':
                hab = source['hab'] if source else None
            elif hab == '$chosen':
                hab = ctx.get('chosen')
            if hab and slot['hab'] != hab:
                continue
        if flt.get('nest') and not any(_nest_match(bird, nest) for nest in flt['nest']):
            continue
        if 'wingspan_lt' in flt and not _wingspan_lt(bird, flt['wingspan_lt']):
            continue
        if 'wingspan_gt' in flt and not _wingspan_gt(bird, flt['wingspan_gt']):
            continue
        if flt.get('column') == 'this' and source is not None and slot['col'] != source['col']:
            continue
        if flt.get('row_or_column') == 'this' and source is not None:
            if not (slot['hab'] == source['hab'] or slot['col'] == source['col']):
                continue
        if flt.get('adjacent') and source is not None:
            dr = abs(HABITATS.index(slot['hab']) - HABITATS.index(source['hab']))
            dc = abs(slot['col'] - source['col'])
            if not ((dr == 1 and dc == 0) or (dr == 0 and dc == 1)):
                continue
        if flt.get('has_eggs') and slot['eggs'] <= 0:
            continue
        if flt.get('exclude_this') and source is not None and slot['uid'] == source['uid']:
            continue
        out.append(slot)
    return out


def _recipients(state: Dict, ctx: Dict, who: str, op: Dict) -> List[str]:
    order = state['turn_order']
    me = ctx['player']
    start = order.index(me)
    rotated = order[start:] + order[:start]
    if who == 'all':
        return rotated
    if who == 'others':
        return rotated[1:]
    if who == 'fewest_birds':
        hab = op.get('habitat')
        counts = {pid: _bird_count(_player(state, pid), hab) for pid in order}
        low = min(counts.values())
        return [pid for pid in order if counts[pid] == low]
    return [me]


def _allowed_foods(state: Dict, foods: Optional[List[str]]) -> List[str]:
    foods = list(foods or [])
    if 'any' in foods or 'wild' in foods:
        return list(FOODS) + ([NECTAR] if 'oceania' in state['sets'] else [])
    out = []
    for food in foods:
        if food in ALL_FOODS and food not in out:
            out.append(food)
    return out


def _grant_food(state: Dict, pid: str, food: str, count: int, cache_slot: Optional[Dict] = None) -> None:
    if count <= 0:
        return
    if cache_slot is not None:
        cache_slot['cached'][food] = cache_slot['cached'].get(food, 0) + count
        return
    player = _player(state, pid)
    _add_food(player, food, count)
    player['gained_types'].append(food)
    _emit_trigger(state, 'gain_food_type', player=pid, food=food, count=count)


def _dice_options(state: Dict, foods: Optional[List[str]] = None) -> List[Dict]:
    options = []
    allowed = _allowed_foods(state, foods) if foods else None
    for index, face in enumerate(state['feeder']):
        for food in _face_foods(face):
            if allowed is not None and food not in allowed:
                continue
            options.append({'value': str(index) + ':' + food, 'die': index, 'food': food, 'face': face})
    return options


def _take_dice(state: Dict, pid: str, choices: List[str], cache_slot: Optional[Dict] = None) -> int:
    chosen = []
    seen = set()
    for value in choices:
        if not isinstance(value, str) or ':' not in value:
            continue
        index_text, food = value.split(':', 1)
        if not index_text.isdigit():
            continue
        index = int(index_text)
        if index in seen or index >= len(state['feeder']):
            continue
        if food not in _face_foods(state['feeder'][index]):
            continue
        seen.add(index)
        chosen.append((index, food))
    for index, food in sorted(chosen, reverse=True):
        state['feeder'].pop(index)
        _grant_food(state, pid, food, 1, cache_slot)
    _ensure_feeder(state)
    return len(chosen)


def _answer_values(answer: Any) -> List[Any]:
    if isinstance(answer, list):
        return answer
    if isinstance(answer, dict):
        if 'values' in answer and isinstance(answer['values'], list):
            return answer['values']
        if 'value' in answer:
            return [answer['value']]
    if answer is None:
        return []
    return [answer]


def _answer_counts(answer: Any) -> Dict[str, int]:
    if isinstance(answer, dict):
        if isinstance(answer.get('counts'), dict):
            return {key: int(value) for key, value in answer['counts'].items() if int(value) > 0}
        values = _answer_values(answer)
        counts: Dict[str, int] = {}
        for value in values:
            counts[value] = counts.get(value, 0) + 1
        return counts
    return {}


def _answer_items(answer: Any) -> List[Dict]:
    if isinstance(answer, dict) and isinstance(answer.get('items'), list):
        return [item for item in answer['items'] if isinstance(item, dict)]
    return []


# ---------------------------------------------------------------------------
# food ops
# ---------------------------------------------------------------------------
def _op_reset_feeder(state, frame, op, ctx):
    _roll_feeder(state)


def _op_gain_food(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    who = op.get('who', 'self')
    if who == 'each':
        _ask(state, ctx, dict(op, op='_each_start'), 'players',
             [{'value': pid} for pid in state['turn_order']], 1, 1)
        return
    for pid in _recipients(state, ctx, who, op):
        inner = {'op': '_gain_supply_one' if op['src'] == 'supply' else '_gain_feeder_one',
                 'foods': op.get('foods') or ['any'], 'n': count,
                 'cache': op.get('cache') if pid == ctx['player'] else None,
                 'may_cache': op.get('may_cache', True)}
        _push_ops(state, [inner], ctx, player=pid,
                  slot=ctx.get('slot') if pid == ctx['player'] else None)


def _apply_each_start(state, frame, op, ctx, answer):
    start = (_answer_values(answer) or [ctx['player']])[0]
    order = state['turn_order']
    index = order.index(start) if start in order else order.index(ctx['player'])
    rotated = order[index:] + order[:index]
    for pid in rotated:
        _push_ops(state, [{'op': '_gain_feeder_one', 'foods': op.get('foods') or ['any'],
                           'n': op.get('n', 1), 'cache': None}], ctx, player=pid, slot=None)


def _op_gain_supply_one(state, frame, op, ctx):
    count = op.get('n', 1)
    if count <= 0:
        ctx['last'] = 0
        return
    foods = op.get('foods') or ['any']
    player = _player(state, ctx['player'])
    if 'gained_this_turn' in foods:
        gained = []
        for food in player['gained_types']:
            if food not in gained:
                gained.append(food)
        allowed = gained or _allowed_foods(state, ['any'])
    else:
        allowed = _allowed_foods(state, foods)
    if not allowed:
        ctx['last'] = 0
        return
    cache = op.get('cache')
    slot = _source_slot(state, ctx) if cache == 'this' else None
    if len(allowed) == 1:
        _grant_food(state, ctx['player'], allowed[0], count, slot)
        ctx['last'] = count
        return
    _ask(state, ctx, op, 'food_types', [{'value': food} for food in allowed], 1, 1, {'n': count})


def _apply_gain_supply_one(state, frame, op, ctx, answer):
    food = (_answer_values(answer) or [None])[0]
    slot = _source_slot(state, ctx) if op.get('cache') == 'this' else None
    if food:
        _grant_food(state, ctx['player'], food, op.get('n', 1), slot)
        ctx['last'] = op.get('n', 1)


def _op_gain_feeder_one(state, frame, op, ctx):
    count = op.get('n', 1)
    _ensure_feeder(state)
    if _feeder_same_face(state) and not ctx.get('rerolled'):
        _ask(state, ctx, dict(op, op='_reroll'), 'options',
             [{'value': 'reroll'}, {'value': 'keep'}], 1, 1)
        return
    foods = op.get('foods') or ['any']
    options = _dice_options(state, None if 'any' in foods else foods)
    if not options or count <= 0:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'dice', options, 0, min(count, len(state['feeder'])), {'foods': foods})


def _apply_reroll(state, frame, op, ctx, answer):
    ctx['rerolled'] = True
    if (_answer_values(answer) or ['keep'])[0] == 'reroll':
        _roll_feeder(state)
    again = {key: value for key, value in op.items() if key != 'op'}
    again['op'] = '_gain_feeder_one'
    _push_ops(state, [again], ctx)


def _apply_gain_feeder_one(state, frame, op, ctx, answer):
    slot = _source_slot(state, ctx) if op.get('cache') == 'this' else None
    ctx['last'] = _take_dice(state, ctx['player'], [str(v) for v in _answer_values(answer)], slot)


def _op_gain_all_feeder(state, frame, op, ctx):
    foods = op.get('foods') or ['any']
    _ensure_feeder(state)
    options = _dice_options(state, None if 'any' in foods else foods)
    if not options:
        ctx['last'] = 0
        return
    if op.get('cache') == 'this' and op.get('may_cache', True):
        _ask(state, ctx, dict(op, op='_cache_choice'), 'options',
             [{'value': 'cache'}, {'value': 'keep'}], 1, 1)
        return
    ctx['last'] = _take_all_matching(state, ctx, op, cache=op.get('cache') == 'this')


def _take_all_matching(state, ctx, op, cache=False):
    foods = op.get('foods') or ['any']
    options = _dice_options(state, None if 'any' in foods else foods)
    slot = _source_slot(state, ctx) if cache else None
    pid = ctx['player']
    taken = set()
    for option in options:
        if option['die'] in taken:
            continue
        taken.add(option['die'])
        _grant_food(state, pid, option['food'], 1, slot)
    state['feeder'] = [face for index, face in enumerate(state['feeder']) if index not in taken]
    _ensure_feeder(state)
    count = len(taken)
    if op.get('split_half') and count > 1:
        player = _player(state, pid)
        give_back = count // 2
        others = [other for other in state['turn_order'] if other != pid]
        order = state['turn_order']
        start = order.index(pid)
        rotated = (order[start:] + order[:start])[1:]
        while give_back > 0 and rotated:
            target = rotated.pop(0)
            for food in ALL_FOODS:
                if give_back <= 0:
                    break
                if player['food'].get(food, 0) > 0:
                    player['food'][food] -= 1
                    _add_food(_player(state, target), food, 1)
                    give_back -= 1
        ctx['last'] = count - (count // 2)
        return ctx['last']
    ctx['last'] = count
    return count


def _apply_cache_choice(state, frame, op, ctx, answer):
    choice = (_answer_values(answer) or ['keep'])[0]
    inner = {key: value for key, value in op.items() if key != 'op'}
    inner['op'] = '_gain_all_feeder'
    inner['cache'] = 'this' if choice == 'cache' else None
    inner['may_cache'] = False
    _push_ops(state, [inner], ctx)


def _op_gain_feeder_each_type(state, frame, op, ctx):
    _ensure_feeder(state)
    types = []
    for face in state['feeder']:
        for food in _face_foods(face):
            if food not in types:
                types.append(food)
    for food in types:
        _grant_food(state, ctx['player'], food, op.get('n', 1))
    state['feeder'] = []
    _ensure_feeder(state)
    ctx['last'] = len(types) * op.get('n', 1)


def _op_discard_food(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    allowed = _allowed_foods(state, op.get('foods'))
    available = {food: player['food'].get(food, 0) for food in allowed}
    total = sum(available.values())
    limit = total if op.get('n') == 'any' else min(_eval_n(state, ctx, op.get('n', 1)), total)
    if op.get('upto') is False and not op.get('optional'):
        limit = min(limit, total)
    if total <= 0 or limit <= 0:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'food_counts', [{'value': food, 'max': available[food]} for food in allowed],
         0 if (op.get('optional') or op.get('upto') or op.get('n') == 'any') else 1, limit,
         {'available': available})


def _apply_discard_food(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    counts = _answer_counts(answer)
    spent = 0
    for food, count in counts.items():
        count = min(int(count), player['food'].get(food, 0))
        if count <= 0 or food not in _allowed_foods(state, op.get('foods')):
            continue
        player['food'][food] -= count
        spent += count
        if food == NECTAR:
            hab = op.get('to_nectar') or _source_hab(state, ctx) or state.get('active_habitat')
            if hab:
                state['spent_nectar'][ctx['player']][hab] += count
    ctx['last'] = spent


def _op_cache_food(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    targets = _cache_targets(state, ctx, op)
    if not targets or count <= 0:
        ctx['last'] = 0
        return
    if len(targets) == 1:
        ctx['targets'] = [slot['uid'] for slot in targets]
        _cache_on_targets(state, ctx, op, targets, count)
        return
    options = [{'value': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'], 'col': slot['col']}
               for slot in targets]
    flt = op.get('filter') or {}
    _ask(state, ctx, op, 'birds', options, int(flt.get('min', 1)), int(flt.get('max', len(options))))


def _cache_targets(state, ctx, op):
    on = op.get('on', 'this')
    if on == 'this':
        slot = _source_slot(state, ctx)
        return [slot] if slot else []
    flt = dict(op.get('filter') or {})
    flt.pop('min', None)
    flt.pop('max', None)
    return _matching_slots(state, ctx, flt)


def _apply_cache_food(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    wanted = [str(value) for value in _answer_values(answer)]
    targets = [player['slots'][uid] for uid in wanted if uid in player['slots']]
    count = _eval_n(state, ctx, op.get('n', 1))
    if targets and count > 0:
        _cache_on_targets(state, ctx, op, targets, count)


def _cache_on_targets(state, ctx, op, targets, count):
    src = op.get('src', 'supply')
    foods = op.get('foods') or ['any']
    total = 0
    if src == 'supply':
        allowed = _allowed_foods(state, foods)
        food = allowed[0] if allowed else FOODS[0]
        for slot in targets:
            slot['cached'][food] = slot['cached'].get(food, 0) + count
            total += count
    elif src == 'personal':
        player = _player(state, ctx['player'])
        allowed = _allowed_foods(state, foods)
        for slot in targets:
            left = count
            for food in allowed:
                take = min(left, player['food'].get(food, 0))
                if take > 0:
                    player['food'][food] -= take
                    slot['cached'][food] = slot['cached'].get(food, 0) + take
                    left -= take
                    total += take
    elif src == 'feeder':
        slot = targets[0]
        before = sum(slot['cached'].values())
        options = _dice_options(state, None if 'any' in foods else foods)
        picks = []
        used = set()
        for option in options:
            if option['die'] in used:
                continue
            used.add(option['die'])
            picks.append(option['value'])
            if len(picks) >= count:
                break
        _take_dice(state, ctx['player'], picks, slot)
        total = sum(slot['cached'].values()) - before
    ctx['last'] = total


def _op_steal_food(state, frame, op, ctx):
    target = ctx.get('target')
    if not target:
        ctx['last'] = 0
        return
    victim = _player(state, target)
    allowed = _allowed_foods(state, op.get('foods'))
    available = {food: victim['food'].get(food, 0) for food in allowed}
    best = max(available, key=lambda food: available[food]) if available else None
    count = min(_eval_n(state, ctx, op.get('n', 1)), available.get(best, 0)) if best else 0
    if count > 0:
        victim['food'][best] -= count
        if op.get('dest') == 'cache':
            slot = _source_slot(state, ctx)
            if slot is not None:
                slot['cached'][best] = slot['cached'].get(best, 0) + count
            else:
                _grant_food(state, ctx['player'], best, count)
        else:
            _grant_food(state, ctx['player'], best, count)
    for _ in range(op.get('victim_die', 0)):
        _ensure_feeder(state)
        options = _dice_options(state)
        if options:
            _take_dice(state, target, [options[0]['value']])
    ctx['last'] = count


def _op_trade_food(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    options = [{'value': food, 'max': player['food'].get(food, 0)}
               for food in ALL_FOODS if player['food'].get(food, 0) > 0]
    if not options:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'food_types', options, 1, 1)


def _apply_trade_food(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    given = (_answer_values(answer) or [None])[0]
    if not given or player['food'].get(given, 0) <= 0:
        ctx['last'] = 0
        return
    player['food'][given] -= 1
    ctx['trade_from'] = given
    allowed = [food for food in _allowed_foods(state, ['any']) if food != given]
    _push_ops(state, [{'op': '_trade_gain', 'foods': allowed}], ctx)


def _op_trade_gain(state, frame, op, ctx):
    _ask(state, ctx, op, 'food_types', [{'value': food} for food in op['foods']], 1, 1)


def _apply_trade_gain(state, frame, op, ctx, answer):
    food = (_answer_values(answer) or [None])[0]
    if food:
        _grant_food(state, ctx['player'], food, 1)
        ctx['last'] = 1


def _op_give_food(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    allowed = _allowed_foods(state, op.get('foods'))
    count = min(_eval_n(state, ctx, op.get('n', 1)),
                sum(player['food'].get(food, 0) for food in allowed))
    if count <= 0:
        ctx['last'] = 0
        return
    others = [{'value': pid} for pid in state['turn_order'] if pid != ctx['player']]
    if not others:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'players', others, 1, 1, {'n': count})


def _apply_give_food(state, frame, op, ctx, answer):
    target = (_answer_values(answer) or [None])[0]
    player = _player(state, ctx['player'])
    if not target or target not in state['players']:
        ctx['last'] = 0
        return
    allowed = _allowed_foods(state, op.get('foods'))
    left = op.get('n', 1)
    given = 0
    for food in allowed:
        take = min(left, player['food'].get(food, 0))
        if take > 0:
            player['food'][food] -= take
            _add_food(_player(state, target), food, take)
            left -= take
            given += take
    ctx['last'] = given


def _op_remove_die(state, frame, op, ctx):
    _ensure_feeder(state)
    options = _dice_options(state)
    count = min(_eval_n(state, ctx, op.get('n', 1)), len(state['feeder']))
    if count <= 0:
        return
    _ask(state, ctx, op, 'dice', options, count, count)


def _apply_remove_die(state, frame, op, ctx, answer):
    indices = set()
    for value in _answer_values(answer):
        if isinstance(value, str) and ':' in value and value.split(':', 1)[0].isdigit():
            indices.add(int(value.split(':', 1)[0]))
    state['feeder'] = [face for index, face in enumerate(state['feeder']) if index not in indices]
    _ensure_feeder(state)


# ---------------------------------------------------------------------------
# egg ops
# ---------------------------------------------------------------------------
def _op_lay_eggs(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    who = op.get('who', 'self')
    for pid in _recipients(state, ctx, who, op):
        inner = dict(op)
        inner['op'] = '_lay_eggs_one'
        inner['n'] = count
        inner.pop('who', None)
        _push_ops(state, [inner], ctx, player=pid,
                  slot=ctx.get('slot') if pid == ctx['player'] else None)


def _lay_candidates(state, ctx, op):
    target = op.get('target', 'this')
    if target == 'this':
        slot = _source_slot(state, ctx)
        return [slot] if slot is not None and _egg_room(slot) > 0 else []
    if target == 'any':
        return [slot for slot in _all_slots(_player(state, ctx['player'])) if _egg_room(slot) > 0]
    return [slot for slot in _matching_slots(state, ctx, op.get('filter') or {}) if _egg_room(slot) > 0]


def _op_lay_eggs_one(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    if count <= 0:
        ctx['last'] = 0
        return
    candidates = _lay_candidates(state, ctx, op)
    if not candidates:
        ctx['last'] = 0
        return
    flt = op.get('filter') or {}
    if op.get('target') == 'filter' and flt.get('each'):
        laid = 0
        for slot in candidates:
            room = _egg_room(slot)
            put = min(room, count)
            slot['eggs'] += put
            laid += put
        ctx['last'] = laid
        return
    if op.get('target') == 'this' or len(candidates) == 1:
        slot = candidates[0]
        put = min(_egg_room(slot), count)
        slot['eggs'] += put
        ctx['last'] = put
        return
    room = sum(_egg_room(slot) for slot in candidates)
    limit = min(count, room)
    options = [{'value': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'], 'col': slot['col'],
                'room': _egg_room(slot)} for slot in candidates]
    _ask(state, ctx, op, 'egg_lay', options, 0 if op.get('optional') or op.get('upto') else 1, limit,
         {'total': limit})


def _apply_lay_eggs_one(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    candidates = {slot['uid']: slot for slot in _lay_candidates(state, ctx, op)}
    limit = _eval_n(state, ctx, op.get('n', 1))
    laid = 0
    for item in _answer_items(answer):
        slot = candidates.get(str(item.get('uid')))
        count = int(item.get('n', 1) or 0)
        if slot is None or count <= 0:
            continue
        put = min(count, _egg_room(slot), limit - laid)
        if put > 0:
            slot['eggs'] += put
            laid += put
    ctx['last'] = laid


def _op_discard_eggs(state, frame, op, ctx):
    who = op.get('who', 'self')
    for pid in _recipients(state, ctx, who, op):
        inner = dict(op)
        inner['op'] = '_discard_eggs_one'
        inner.pop('who', None)
        _push_ops(state, [inner], ctx, player=pid,
                  slot=ctx.get('slot') if pid == ctx['player'] else None)


def _discard_egg_candidates(state, ctx, op):
    if op.get('target') == 'filter':
        slots = _matching_slots(state, ctx, op.get('filter') or {})
    else:
        slots = _all_slots(_player(state, ctx['player']))
    if op.get('filter', {}).get('exclude_this') and op.get('target') != 'filter':
        source = _source_slot(state, ctx)
        slots = [slot for slot in slots if source is None or slot['uid'] != source['uid']]
    return [slot for slot in slots if slot['eggs'] > 0]


def _op_discard_eggs_one(state, frame, op, ctx):
    candidates = _discard_egg_candidates(state, ctx, op)
    if not candidates:
        ctx['last'] = 0
        return
    total = sum(slot['eggs'] for slot in candidates)
    limit = total if op.get('n') == 'all' else min(_eval_n(state, ctx, op.get('n', 1)), total)
    options = [{'value': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'], 'col': slot['col'],
                'eggs': slot['eggs']} for slot in candidates]
    max_birds = op.get('max_birds') or len(options)
    _ask(state, ctx, op, 'egg_discard', options, 0 if op.get('optional') else 1, limit,
         {'max_birds': max_birds, 'all': op.get('n') == 'all'})


def _apply_discard_eggs_one(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    candidates = {slot['uid']: slot for slot in _discard_egg_candidates(state, ctx, op)}
    limit = 99 if op.get('n') == 'all' else _eval_n(state, ctx, op.get('n', 1))
    dropped = 0
    used = 0
    for item in _answer_items(answer):
        slot = candidates.get(str(item.get('uid')))
        if slot is None:
            continue
        if op.get('max_birds') and used >= int(op['max_birds']):
            break
        count = slot['eggs'] if op.get('n') == 'all' else int(item.get('n', 1) or 0)
        count = min(count, slot['eggs'], limit - dropped)
        if count > 0:
            slot['eggs'] -= count
            dropped += count
            used += 1
    ctx['last'] = dropped


# ---------------------------------------------------------------------------
# card ops
# ---------------------------------------------------------------------------
def _draw_from_discard_pile(state: Dict, count: int) -> List[str]:
    if not state['discard']:
        return []
    rng = _rng(state)
    rng.shuffle(state['discard'])
    _save_rng(state, rng)
    out = []
    while state['discard'] and len(out) < count:
        out.append(state['discard'].pop())
    return out


def _tuck_cards(state: Dict, pid: str, slot: Dict, cards: List[str]) -> int:
    for card in cards:
        slot['tucked'] += 1
        state['tucked'].append(card)
        _emit_trigger(state, 'tuck', player=pid, count=1)
    return len(cards)


def _tuck_from_deck(state: Dict, pid: str, slot: Dict, count: int, ctx: Dict) -> int:
    cards = []
    if ctx.get('look_card'):
        cards.append(ctx.pop('look_card'))
    if len(cards) < count:
        cards.extend(_draw_from_deck(state, count - len(cards)))
    return _tuck_cards(state, pid, slot, cards)


def _card_matches(bid: str, cond: Dict) -> bool:
    if not cond:
        return True
    bird = _bird(bid)
    if 'wingspan_lt' in cond and not _wingspan_lt(bird, cond['wingspan_lt']):
        return False
    if 'wingspan_gt' in cond and not _wingspan_gt(bird, cond['wingspan_gt']):
        return False
    if 'food_any' in cond and not any(food in _food_symbols(bird) for food in cond['food_any']):
        return False
    if 'habitat' in cond and cond['habitat'] not in bird['habitats']:
        return False
    if 'nest' in cond and not any(_nest_match(bird, nest) for nest in cond['nest']):
        return False
    return True


def _tray_candidates(state: Dict, flt: Optional[Dict]) -> List[Tuple[int, str]]:
    out = []
    for index, card in enumerate(state['tray']):
        if card is not None and _card_matches(card, flt or {}):
            out.append((index, card))
    return out


def _take_tray(state: Dict, index: int) -> Optional[str]:
    card = state['tray'][index]
    state['tray'][index] = None
    return card


def _finish_draw(state: Dict, ctx: Dict, op: Dict, cards: List[str]) -> None:
    ctx['drawn'] = list(cards)
    ctx['last'] = len(cards)
    player = _player(state, ctx['player'])
    if op.get('discard_end_of_turn'):
        player['eot_discard'] += int(op['discard_end_of_turn'])
    steps = []
    if op.get('tuck'):
        steps.append({'op': '_pick_drawn', 'count': int(op['tuck']), 'dest': 'tuck'})
    if op.get('keep') is not None:
        steps.append({'op': '_pick_drawn', 'count': int(op['keep']), 'dest': 'keep'})
        if op.get('allow_tuck'):
            steps.append({'op': '_kept_tuck_choice'})
    elif not op.get('tuck'):
        steps.append({'op': '_keep_all_drawn'})
    if op.get('give_rest'):
        steps.append({'op': '_give_rest'})
    elif op.get('discard_rest'):
        steps.append({'op': '_discard_rest'})
    if steps:
        _push_ops(state, steps, ctx)


def _op_draw(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    who = op.get('who', 'self')
    for pid in _recipients(state, ctx, who, op):
        inner = dict(op)
        inner['op'] = '_draw_one'
        inner['n'] = count
        inner.pop('who', None)
        _push_ops(state, [inner], ctx, player=pid,
                  slot=ctx.get('slot') if pid == ctx['player'] else None)


def _op_draw_one(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    if count <= 0:
        ctx['last'] = 0
        return
    src = op.get('src', 'any')
    if src == 'deck':
        _finish_draw(state, ctx, op, _draw_from_deck(state, count))
        return
    if src == 'discard':
        _finish_draw(state, ctx, op, _draw_from_discard_pile(state, count))
        return
    options = [{'value': 'deck'}]
    for index, card in enumerate(state['tray']):
        if card is not None:
            options.append({'value': 'tray:' + str(index), 'card': card})
    _ask(state, ctx, op, 'draw_cards', options, 0, count)


def _apply_draw_one(state, frame, op, ctx, answer):
    cards = []
    for value in _answer_values(answer):
        if value == 'deck':
            cards.extend(_draw_from_deck(state, 1))
        elif isinstance(value, str) and value.startswith('tray:'):
            index = int(value.split(':', 1)[1])
            if 0 <= index < 3 and state['tray'][index] is not None:
                card = _take_tray(state, index)
                if card is not None:
                    cards.append(card)
    _finish_draw(state, ctx, op, cards)


def _op_pick_drawn(state, frame, op, ctx):
    drawn = ctx.get('drawn') or []
    count = min(int(op.get('count', 1)), len(drawn))
    if count <= 0:
        return
    if count >= len(drawn):
        _apply_pick_drawn(state, frame, op, ctx, {'values': list(drawn)})
        return
    _ask(state, ctx, op, 'cards', [{'value': card} for card in drawn], count, count)


def _apply_pick_drawn(state, frame, op, ctx, answer):
    drawn = ctx.get('drawn') or []
    chosen = [value for value in _answer_values(answer) if value in drawn]
    player = _player(state, ctx['player'])
    if op.get('dest') == 'tuck':
        slot = _source_slot(state, ctx)
        if slot is not None:
            _tuck_cards(state, ctx['player'], slot, chosen)
    else:
        player['hand'].extend(chosen)
        ctx['kept'] = list(chosen)
    ctx['drawn'] = [card for card in drawn if card not in chosen]


def _op_keep_all_drawn(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    player['hand'].extend(ctx.get('drawn') or [])
    ctx['drawn'] = []


def _op_kept_tuck_choice(state, frame, op, ctx):
    kept = ctx.get('kept') or []
    slot = _source_slot(state, ctx)
    if not kept or slot is None:
        return
    _ask(state, ctx, op, 'options', [{'value': 'hand'}, {'value': 'tuck'}], 1, 1)


def _apply_kept_tuck_choice(state, frame, op, ctx, answer):
    if (_answer_values(answer) or ['hand'])[0] != 'tuck':
        return
    player = _player(state, ctx['player'])
    slot = _source_slot(state, ctx)
    kept = ctx.get('kept') or []
    if slot is None:
        return
    for card in kept:
        if card in player['hand']:
            player['hand'].remove(card)
    _tuck_cards(state, ctx['player'], slot, kept)
    ctx['kept'] = []


def _op_give_rest(state, frame, op, ctx):
    drawn = ctx.get('drawn') or []
    if not drawn:
        return
    others = [{'value': pid} for pid in state['turn_order'] if pid != ctx['player']]
    if not others:
        _op_discard_rest(state, frame, op, ctx)
        return
    _ask(state, ctx, op, 'players', others, 1, 1)


def _apply_give_rest(state, frame, op, ctx, answer):
    target = (_answer_values(answer) or [None])[0]
    drawn = ctx.get('drawn') or []
    if target in state['players']:
        _player(state, target)['hand'].extend(drawn)
    else:
        for card in drawn:
            _discard_card(state, card)
    ctx['drawn'] = []


def _op_discard_rest(state, frame, op, ctx):
    for card in ctx.get('drawn') or []:
        _discard_card(state, card)
    ctx['drawn'] = []


def _op_draft_cards(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 2))
    cards = _draw_from_deck(state, count)
    if not cards:
        return
    ctx['draft'] = list(cards)
    order = state['turn_order']
    start = order.index(ctx['player'])
    rotated = order[start:] + order[:start]
    for pid in reversed(rotated):
        _push_ops(state, [{'op': '_draft_pick'}], ctx, player=pid, slot=None)


def _op_draft_pick(state, frame, op, ctx):
    pool = ctx.get('draft') or []
    pid = ctx['player']
    if not pool:
        return
    if len(pool) == 1 or pid == state['active'] and len(pool) <= 1:
        _player(state, pid)['hand'].append(pool.pop(0))
        return
    _ask(state, ctx, op, 'cards', [{'value': card} for card in pool], 1, 1)


def _apply_draft_pick(state, frame, op, ctx, answer):
    pool = ctx.get('draft') or []
    chosen = (_answer_values(answer) or [None])[0]
    if chosen in pool:
        pool.remove(chosen)
        _player(state, ctx['player'])['hand'].append(chosen)


def _op_tuck(state, frame, op, ctx):
    count = _eval_n(state, ctx, op.get('n', 1))
    if count <= 0:
        ctx['last'] = 0
        return
    target = op.get('target', 'this')
    if target == 'each_bird':
        slots = _matching_slots(state, ctx, op.get('filter') or {})
        total = 0
        for slot in slots:
            total += _tuck_from_deck(state, ctx['player'], slot, count, ctx)
        ctx['last'] = total
        return
    if target == 'chosen_birds':
        flt = dict(op.get('filter') or {})
        slots = _matching_slots(state, ctx, {key: value for key, value in flt.items() if key not in ('min', 'max')})
        if not slots:
            ctx['last'] = 0
            return
        options = [{'value': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'], 'col': slot['col']}
                   for slot in slots]
        low = int(flt.get('min', 1))
        high = int(flt.get('max', len(options)))
        if len(options) == 1:
            _apply_tuck_choose_birds(state, frame, dict(op, op='_tuck_choose_birds'), ctx, {'values': [options[0]['value']]})
            return
        _ask(state, ctx, dict(op, op='_tuck_choose_birds'), 'birds', options, min(low, len(options)),
             min(high, len(options)))
        return
    slot = _source_slot(state, ctx)
    if slot is None:
        ctx['last'] = 0
        return
    _push_ops(state, [{'op': '_tuck_slot', 'slot_uid': slot['uid'], 'src': op.get('src', 'hand'),
                       'n': count, 'tray_filter': op.get('tray_filter'), 'pick': op.get('pick'),
                       'upto': op.get('upto')}], ctx)


def _apply_tuck_choose_birds(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    wanted = [str(value) for value in _answer_values(answer)]
    count = _eval_n(state, ctx, op.get('n', 1))
    steps = []
    for uid in wanted:
        if uid in player['slots']:
            steps.append({'op': '_tuck_slot', 'slot_uid': uid, 'src': op.get('src', 'hand'),
                          'n': count, 'tray_filter': op.get('tray_filter'), 'pick': op.get('pick'),
                          'upto': op.get('upto')})
    if steps:
        ctx['last'] = 0
        _push_ops(state, steps, ctx)


def _op_tuck_slot(state, frame, op, ctx):
    slot = _player(state, ctx['player'])['slots'].get(op.get('slot_uid'))
    if slot is None:
        return
    count = int(op.get('n', 1))
    src = op.get('src', 'hand')
    if src == 'deck':
        ctx['last'] = int(ctx.get('last') or 0) + _tuck_from_deck(state, ctx['player'], slot, count, ctx)
        return
    if src == 'tray':
        candidates = _tray_candidates(state, op.get('tray_filter'))
        if not candidates:
            return
        if op.get('pick') == 'smallest':
            best = min(candidates, key=lambda item: (_bird(item[1])['wingspan'] is None,
                                                     _bird(item[1])['wingspan'] or 0, item[0]))
            card = _take_tray(state, best[0])
            if card is not None:
                ctx['last'] = int(ctx.get('last') or 0) + _tuck_cards(state, ctx['player'], slot, [card])
            return
        _ask(state, ctx, dict(op, op='_tuck_tray', slot_uid=slot['uid']), 'cards',
             [{'value': card, 'tray': index} for index, card in candidates], 1, min(count, len(candidates)))
        return
    hand = _player(state, ctx['player'])['hand']
    if not hand:
        return
    _ask(state, ctx, dict(op, op='_tuck_hand', slot_uid=slot['uid']), 'cards',
         [{'value': card} for card in hand], 0, min(count, len(hand)))


def _apply_tuck_hand(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    slot = player['slots'].get(op.get('slot_uid'))
    chosen = [value for value in _answer_values(answer) if value in player['hand']]
    if slot is None or not chosen:
        return
    for card in chosen:
        player['hand'].remove(card)
    ctx['last'] = int(ctx.get('last') or 0) + _tuck_cards(state, ctx['player'], slot, chosen)


def _apply_tuck_tray(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    slot = player['slots'].get(op.get('slot_uid'))
    chosen = [value for value in _answer_values(answer) if value in state['tray']]
    if slot is None or not chosen:
        return
    for card in chosen:
        index = state['tray'].index(card)
        _take_tray(state, index)
    ctx['last'] = int(ctx.get('last') or 0) + _tuck_cards(state, ctx['player'], slot, chosen)


def _op_discard_cards(state, frame, op, ctx):
    hand = _player(state, ctx['player'])['hand']
    count = min(_eval_n(state, ctx, op.get('n', 1)), len(hand))
    if count <= 0:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'cards', [{'value': card} for card in hand],
         0 if op.get('optional') else count, count)


def _apply_discard_cards(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    chosen = [value for value in _answer_values(answer) if value in player['hand']]
    for card in chosen:
        player['hand'].remove(card)
        _discard_card(state, card)
    ctx['last'] = len(chosen)


def _op_discard_deck_top(state, frame, op, ctx):
    if ctx.get('look_card'):
        _discard_card(state, ctx.pop('look_card'))
        return
    cards = _draw_from_deck(state, 1)
    for card in cards:
        _discard_card(state, card)


def _op_reset_tray(state, frame, op, ctx):
    _reset_tray(state)
    draw_after = int(op.get('draw_after', 0))
    options = [{'value': card} for card in state['tray'] if card is not None]
    if draw_after > 0 and options:
        _ask(state, ctx, dict(op, op='_take_tray_cards'), 'cards', options, 1, min(draw_after, len(options)))


def _apply_take_tray_cards(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    for card in _answer_values(answer):
        if card in state['tray']:
            _take_tray(state, state['tray'].index(card))
            player['hand'].append(card)


def _op_look_deck(state, frame, op, ctx):
    if op.get('count'):
        cards = _draw_from_deck(state, int(op['count']))
        flt = op.get('keep_filter') or {}
        pool = [card for card in cards if _card_matches(card, flt)]
        for card in cards:
            if card not in pool:
                _discard_card(state, card)
        if not pool:
            return
        keep = min(int(op.get('keep', 1)), len(pool))
        _ask(state, ctx, dict(op, op='_look_keep'), 'cards', [{'value': card} for card in pool], keep, keep)
        return
    cards = _draw_from_deck(state, 1)
    if not cards:
        return
    ctx['look_card'] = cards[0]
    branch = op.get('on_true', []) if _card_matches(cards[0], op.get('cond') or {}) else op.get('on_false', [])
    if branch:
        _push_ops(state, branch, ctx)


def _apply_look_keep(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    chosen = [value for value in _answer_values(answer)]
    player['hand'].extend(chosen)
    ctx['kept'] = list(chosen)
    if op.get('allow_tuck') and _source_slot(state, ctx) is not None:
        _push_ops(state, [{'op': '_kept_tuck_choice'}], ctx)


def _op_draw_tray(state, frame, op, ctx):
    if op.get('reset_first') == 'may':
        _ask(state, ctx, dict(op, op='_tray_reset_choice'), 'options',
             [{'value': 'reset'}, {'value': 'refill'}, {'value': 'leave'}], 1, 1)
        return
    _op_draw_tray_now(state, frame, op, ctx)


def _apply_tray_reset_choice(state, frame, op, ctx, answer):
    choice = (_answer_values(answer) or ['leave'])[0]
    if choice == 'reset':
        _reset_tray(state)
    elif choice == 'refill':
        _refill_tray(state)
    inner = {key: value for key, value in op.items() if key != 'op'}
    inner['op'] = '_draw_tray_now'
    inner.pop('reset_first', None)
    _push_ops(state, [inner], ctx)


def _op_draw_tray_now(state, frame, op, ctx):
    candidates = _tray_candidates(state, op.get('filter'))
    count = _eval_n(state, ctx, op.get('n', 1))
    if not candidates or count <= 0:
        ctx['last'] = 0
        return
    options = [{'value': card, 'tray': index} for index, card in candidates]
    if len(options) == 1 and count == 1:
        _apply_draw_tray_now(state, frame, dict(op, op='_draw_tray_now'), ctx, {'values': [options[0]['value']]})
        return
    _ask(state, ctx, dict(op, op='_draw_tray_now'), 'cards', options, 1, min(count, len(options)))


def _apply_draw_tray_now(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    chosen = [value for value in _answer_values(answer) if value in state['tray']]
    slot = _source_slot(state, ctx) if op.get('tuck') else None
    for card in chosen:
        _take_tray(state, state['tray'].index(card))
        if slot is not None:
            _tuck_cards(state, ctx['player'], slot, [card])
        else:
            player['hand'].append(card)
    ctx['last'] = len(chosen)


def _op_bonus(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    if op.get('discard_first') and player['bonus']:
        _ask(state, ctx, dict(op, op='_bonus_discard_first'), 'bonus',
             [{'value': bonus_id} for bonus_id in player['bonus']], 0, 1)
        return
    _bonus_draw_now(state, ctx, op)


def _bonus_draw_now(state: Dict, ctx: Dict, op: Dict) -> None:
    player = _player(state, ctx['player'])
    if op.get('from_discard'):
        pool = list(state['bonus_discard'])
        state['bonus_discard'] = []
    else:
        pool = _draw_bonus(state, _eval_n(state, ctx, op.get('draw', 1)))
    if not pool:
        return
    if op.get('discard_old'):
        player['bonus'].extend(pool)
        drop = min(int(op.get('discard', 0)), len(player['bonus']))
        if drop > 0:
            _ask(state, ctx, dict(op, op='_bonus_discard'), 'bonus',
                 [{'value': bonus_id} for bonus_id in player['bonus']], drop, drop)
        return
    keep = int(op.get('keep', len(pool)))
    if keep >= len(pool):
        player['bonus'].extend(pool)
        return
    _ask(state, ctx, dict(op, op='_bonus_keep'), 'bonus', [{'value': bonus_id} for bonus_id in pool], keep, keep)


def _apply_bonus_discard_first(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    chosen = (_answer_values(answer) or [None])[0]
    if chosen in player['bonus']:
        player['bonus'].remove(chosen)
        state['bonus_discard'].append(chosen)
    inner = {key: value for key, value in op.items() if key != 'op'}
    inner['op'] = '_bonus_draw_now'
    inner.pop('discard_first', None)
    _push_ops(state, [inner], ctx)


def _op_bonus_draw_now(state, frame, op, ctx):
    _bonus_draw_now(state, ctx, op)


def _apply_bonus_keep(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    chosen = [value for value in _answer_values(answer)]
    for bonus_id in chosen:
        player['bonus'].append(bonus_id)
    ctx['last'] = len(chosen)


def _apply_bonus_discard(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    for bonus_id in _answer_values(answer):
        if bonus_id in player['bonus']:
            player['bonus'].remove(bonus_id)
            state['bonus_discard'].append(bonus_id)


def _op_reveal_cache(state, frame, op, ctx):
    cards = _draw_from_deck(state, _eval_n(state, ctx, op.get('n', 1)))
    food = op.get('food')
    symbols = sum(1 for card in cards for item in _food_symbols(_bird(card)) if item == food)
    for card in cards:
        _discard_card(state, card)
    total = symbols * int(op.get('per', 1))
    slot = _source_slot(state, ctx)
    if slot is not None and total > 0:
        slot['cached'][food] = slot['cached'].get(food, 0) + total
    ctx['last'] = total


# ---------------------------------------------------------------------------
# bird ops and meta ops
# ---------------------------------------------------------------------------
def _op_play_bird(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    hab = op.get('habitat')
    if hab == 'this':
        hab = _source_hab(state, ctx)
    eligible = []
    for bid in player['hand']:
        bird = _bird(bid)
        if hab and hab not in bird['habitats']:
            continue
        rows = [hab] if hab else bird['habitats']
        open_rows = [row for row in rows if _first_empty_col(player, row) is not None]
        if not open_rows:
            continue
        for row in open_rows:
            cost = egg_cost_for(player, row, bid, int(op.get('egg_discount', 0)),
                                bool(op.get('ignore_egg_cost')))
            if cost is not None and _eggs_in(player) >= cost and auto_payment(state, player, bird) is not None:
                eligible.append(bid)
                break
    if not eligible:
        return
    _ask(state, ctx, dict(op, op='_play_bird'), 'play', [{'value': bid} for bid in eligible], 1, 1,
         {'habitat': hab, 'egg_discount': op.get('egg_discount', 0),
          'ignore_egg_cost': op.get('ignore_egg_cost', False)})


def _apply_play_bird(state, frame, op, ctx, answer):
    if not isinstance(answer, dict):
        return
    bird = answer.get('bird')
    hab = answer.get('habitat') or op.get('habitat')
    if bird not in _player(state, ctx['player'])['hand']:
        return
    slot = _do_play_bird(state, ctx['player'], bird, hab, answer.get('pay') or {},
                         egg_discount=int(op.get('egg_discount', 0)),
                         ignore_egg_cost=bool(op.get('ignore_egg_cost')), source='power',
                         alt=answer.get('alt'))
    if slot is None:
        return
    if op.get('use_power'):
        color = _bird(bird)['power_color']
        if color in ('white', 'yellow') and _bird(bird)['ops']:
            _push_ops(state, _bird(bird)['ops'], ctx, slot=slot['uid'])


def _op_move_bird(state, frame, op, ctx):
    slot = _source_slot(state, ctx)
    if slot is None:
        return
    player = _player(state, ctx['player'])
    options = [{'value': hab} for hab in _bird(slot['bird'])['habitats']
               if hab != slot['hab'] and _first_empty_col(player, hab) is not None]
    if not options:
        return
    _ask(state, ctx, op, 'habitats', options, 1, 1)


def _apply_move_bird(state, frame, op, ctx, answer):
    hab = (_answer_values(answer) or [None])[0]
    slot = _source_slot(state, ctx)
    player = _player(state, ctx['player'])
    if slot is None or hab not in HABITATS:
        return
    col = _first_empty_col(player, hab)
    if col is None:
        return
    old_hab, old_col, span = slot['hab'], slot['col'], slot.get('span', 1)
    for index in range(span):
        player['board'][old_hab][old_col + index] = None
    slot['hab'] = hab
    slot['col'] = col
    for index in range(span):
        player['board'][hab][col + index] = slot['uid']
    ctx['last'] = 1


def _op_replace_bird(state, frame, op, ctx):
    slot = _source_slot(state, ctx)
    player = _player(state, ctx['player'])
    targets = [other for other in _row_slots(player, op.get('habitat')) if slot is None or other['uid'] != slot['uid']]
    if not targets:
        ctx['last'] = 0
        return
    _ask(state, ctx, op, 'birds', [{'value': other['uid'], 'bird': other['bird'], 'hab': other['hab'],
                                    'col': other['col']} for other in targets], 1, 1)


def _apply_replace_bird(state, frame, op, ctx, answer):
    player = _player(state, ctx['player'])
    slot = _source_slot(state, ctx)
    victim = player['slots'].get(str((_answer_values(answer) or [''])[0]))
    if slot is None or victim is None or victim['uid'] == slot['uid']:
        ctx['last'] = 0
        return
    hab, col, span = victim['hab'], victim['col'], victim.get('span', 1)
    _discard_card(state, victim['bird'])
    del player['slots'][victim['uid']]
    old_hab, old_col, old_span = slot['hab'], slot['col'], slot.get('span', 1)
    for index in range(old_span):
        player['board'][old_hab][old_col + index] = None
    slot['hab'] = hab
    slot['col'] = col
    slot['span'] = span
    for index in range(span):
        player['board'][hab][col + index] = slot['uid']
    ctx['last'] = 1


def _copyable(bird: Dict, op: Dict) -> bool:
    if not bird['ops']:
        return False
    if op.get('predator_only'):
        return bool(bird['predator'])
    return bird['power_color'] == 'brown'


def _op_copy_power(state, frame, op, ctx):
    if int(ctx.get('copy_depth') or 0) >= 2:
        return
    player = _player(state, ctx['player'])
    source = _source_slot(state, ctx)
    if op.get('scope') == 'this_habitat':
        owner = ctx['player']
        hab = source['hab'] if source else None
        candidates = [slot for slot in _row_slots(player, hab) if source is None or slot['uid'] != source['uid']]
    else:
        order = state['turn_order']
        index = order.index(ctx['player'])
        owner = order[(index + (1 if op.get('scope') == 'right_player' else -1)) % len(order)]
        hab = op.get('habitat')
        candidates = _row_slots(_player(state, owner), hab)
    candidates = [slot for slot in candidates if _copyable(_bird(slot['bird']), op)]
    if not candidates:
        return
    options = [{'value': owner + '|' + slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'],
                'col': slot['col'], 'owner': owner} for slot in candidates]
    _ask(state, ctx, op, 'birds', options, 1, 1)


def _apply_copy_power(state, frame, op, ctx, answer):
    value = (_answer_values(answer) or [''])[0]
    if not isinstance(value, str) or '|' not in value:
        return
    owner, uid = value.split('|', 1)
    slot = _player(state, owner)['slots'].get(uid) if owner in state['players'] else None
    if slot is None:
        return
    _push_ops(state, _bird(slot['bird'])['ops'], ctx, player=owner, slot=uid,
              copy_depth=int(ctx.get('copy_depth') or 0) + 1)


def _op_choose_player(state, frame, op, ctx):
    who = op.get('who', 'other')
    options = [{'value': pid} for pid in state['turn_order'] if who == 'any' or pid != ctx['player']]
    if not options:
        return
    _ask(state, ctx, op, 'players', options, 1, 1, {'target_habitat': op.get('target_habitat')})


def _apply_choose_player(state, frame, op, ctx, answer):
    target = (_answer_values(answer) or [None])[0]
    if target not in state['players']:
        return
    extra = {'target': target, 'target_habitat': op.get('target_habitat')}
    me = ctx['player']
    if op.get('self_ops'):
        _push_ops(state, op['self_ops'], ctx, **extra)
    if op.get('target_ops'):
        _push_ops(state, op['target_ops'], ctx, player=target, slot=None, **extra)
    if op.get('both'):
        for pid in (target, me):
            _push_ops(state, op['both'], ctx, player=pid, slot=ctx.get('slot') if pid == me else None, **extra)
    if op.get('then'):
        _push_ops(state, op['then'], ctx, **extra)


def _op_choose_habitat(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    options = []
    for hab in HABITATS:
        if op.get('require') == 'no_eggs' and _eggs_in(player, hab) > 0:
            continue
        options.append({'value': hab})
    if not options:
        return
    _ask(state, ctx, op, 'habitats', options, 1, 1)


def _apply_choose_habitat(state, frame, op, ctx, answer):
    hab = (_answer_values(answer) or [None])[0]
    if hab in HABITATS:
        ctx['chosen'] = hab
        if op.get('then'):
            _push_ops(state, op['then'], ctx)


def _op_choose_option(state, frame, op, ctx):
    options = [{'value': str(index), 'label': option.get('label', str(index))}
               for index, option in enumerate(op.get('options', []))]
    if not options:
        return
    _ask(state, ctx, op, 'options', options, 1, 1,
         {'labels': [option.get('label', str(index)) for index, option in enumerate(op.get('options', []))]})


def _apply_choose_option(state, frame, op, ctx, answer):
    value = (_answer_values(answer) or [None])[0]
    try:
        index = int(value)
    except (TypeError, ValueError):
        return
    options = op.get('options', [])
    if 0 <= index < len(options):
        _push_ops(state, options[index].get('ops', []), ctx)


def _op_if(state, frame, op, ctx):
    branch = op.get('then', []) if _eval_cond(state, ctx, op.get('cond') or {}) else op.get('else', [])
    if branch:
        _push_ops(state, branch, ctx)


def _op_all_players(state, frame, op, ctx):
    order = state['turn_order']
    start = order.index(ctx['player'])
    rotated = order[start:] + order[:start]
    if not op.get('include_self', True):
        rotated = rotated[1:]
    for pid in reversed(rotated):
        _push_ops(state, op.get('ops', []), ctx, player=pid,
                  slot=ctx.get('slot') if pid == ctx['player'] else None)


def _op_predator_roll(state, frame, op, ctx):
    outside = _dice_outside(state)
    if outside <= 0:
        ctx['last'] = 0
        return
    rng = _rng(state)
    hits = 0
    for index in range(outside):
        face = rng.choice(state['dice'][index % len(state['dice'])])
        if any(food in _face_foods(face) for food in op.get('foods', [])):
            hits += 1
    _save_rng(state, rng)
    ctx['last'] = hits
    if hits > 0:
        _emit_trigger(state, 'predator_success', player=ctx['player'])
        _push_ops(state, op.get('on_success', []), ctx)


def _op_count_double_goal(state, frame, op, ctx):
    slot = _source_slot(state, ctx)
    if slot is not None:
        slot['double'] = True


def _op_trigger(state, frame, op, ctx):
    return


def _op_checkpoint(state, frame, op, ctx):
    _process_triggers(state, ctx)


# ---------------------------------------------------------------------------
# once-between-turns (pink) triggers
# ---------------------------------------------------------------------------
def _trigger_op(bird: Dict) -> Optional[Dict]:
    for op in bird['ops']:
        if op.get('op') == 'trigger':
            return op
    return None


def _trigger_matches(trigger: Dict, event: Dict) -> bool:
    on = trigger.get('on')
    if on == 'lay_eggs_action':
        return event.get('on') == 'action' and event.get('action') == 'lay_eggs'
    if on == 'gain_food_action':
        if event.get('on') != 'action' or event.get('action') != 'gain_food':
            return False
        if trigger.get('food'):
            return trigger['food'] in (event.get('gained') or [])
        return True
    if on == 'play_in_habitat':
        return event.get('on') == 'play_in_habitat' and event.get('habitat') == trigger.get('habitat')
    if on == 'predator_success':
        return event.get('on') == 'predator_success'
    if on == 'tuck':
        return event.get('on') == 'tuck'
    if on == 'gain_food_type':
        return event.get('on') == 'gain_food_type' and event.get('food') == trigger.get('food')
    return False


def _process_triggers(state: Dict, ctx: Dict) -> None:
    events = state['triggers']
    if not events:
        return
    state['triggers'] = []
    if state['phase'] != 'playing':
        return
    for event in events:
        actor = event.get('player')
        for pid in state['turn_order']:
            if pid == actor or pid == state['active']:
                continue
            player = _player(state, pid)
            for slot in _all_slots(player):
                bird = _bird(slot['bird'])
                if bird['power_color'] != 'pink' or player['pink_used'].get(slot['uid']):
                    continue
                trigger = _trigger_op(bird)
                if trigger is None or not _trigger_matches(trigger, event):
                    continue
                effect = [op for op in bird['ops'] if op.get('op') != 'trigger']
                pink_ctx = dict(ctx)
                pink_ctx.update(player=pid, slot=slot['uid'])
                _ask(state, pink_ctx, {'op': '_pink_use', 'ops': effect}, 'options',
                     [{'value': 'use'}, {'value': 'skip'}], 1, 1, {'bird': slot['bird']})


def _apply_pink_use(state, frame, op, ctx, answer):
    if (_answer_values(answer) or ['skip'])[0] != 'use':
        return
    slot = _source_slot(state, ctx)
    player = _player(state, ctx['player'])
    if slot is not None:
        player['pink_used'][slot['uid']] = True
    if op.get('ops'):
        _push_ops(state, op['ops'], ctx)


_OPS = {
    'reset_feeder': _op_reset_feeder,
    'gain_food': _op_gain_food,
    '_gain_supply_one': _op_gain_supply_one,
    '_gain_feeder_one': _op_gain_feeder_one,
    'gain_all_feeder': _op_gain_all_feeder,
    'gain_feeder_each_type': _op_gain_feeder_each_type,
    'discard_food': _op_discard_food,
    'cache_food': _op_cache_food,
    'steal_food': _op_steal_food,
    'trade_food': _op_trade_food,
    '_trade_gain': _op_trade_gain,
    'give_food': _op_give_food,
    'remove_die': _op_remove_die,
    'lay_eggs': _op_lay_eggs,
    '_lay_eggs_one': _op_lay_eggs_one,
    'discard_eggs': _op_discard_eggs,
    '_discard_eggs_one': _op_discard_eggs_one,
    'draw': _op_draw,
    '_draw_one': _op_draw_one,
    '_pick_drawn': _op_pick_drawn,
    '_keep_all_drawn': _op_keep_all_drawn,
    '_kept_tuck_choice': _op_kept_tuck_choice,
    '_give_rest': _op_give_rest,
    '_discard_rest': _op_discard_rest,
    'draft_cards': _op_draft_cards,
    '_draft_pick': _op_draft_pick,
    'tuck': _op_tuck,
    '_tuck_slot': _op_tuck_slot,
    'discard_cards': _op_discard_cards,
    'discard_deck_top': _op_discard_deck_top,
    'reset_tray': _op_reset_tray,
    'look_deck': _op_look_deck,
    'draw_tray': _op_draw_tray,
    '_draw_tray_now': _op_draw_tray_now,
    'bonus': _op_bonus,
    '_bonus_draw_now': _op_bonus_draw_now,
    'reveal_cache': _op_reveal_cache,
    'play_bird': _op_play_bird,
    'move_bird': _op_move_bird,
    'replace_bird': _op_replace_bird,
    'copy_power': _op_copy_power,
    'choose_player': _op_choose_player,
    'choose_habitat': _op_choose_habitat,
    'choose_option': _op_choose_option,
    'if': _op_if,
    'all_players': _op_all_players,
    'predator_roll': _op_predator_roll,
    'count_double_goal': _op_count_double_goal,
    'trigger': _op_trigger,
    '_checkpoint': _op_checkpoint,
}

_APPLY = {
    '_each_start': _apply_each_start,
    '_gain_supply_one': _apply_gain_supply_one,
    '_reroll': _apply_reroll,
    '_gain_feeder_one': _apply_gain_feeder_one,
    '_cache_choice': _apply_cache_choice,
    'discard_food': _apply_discard_food,
    'cache_food': _apply_cache_food,
    'trade_food': _apply_trade_food,
    '_trade_gain': _apply_trade_gain,
    'give_food': _apply_give_food,
    'remove_die': _apply_remove_die,
    '_lay_eggs_one': _apply_lay_eggs_one,
    '_discard_eggs_one': _apply_discard_eggs_one,
    '_draw_one': _apply_draw_one,
    '_pick_drawn': _apply_pick_drawn,
    '_kept_tuck_choice': _apply_kept_tuck_choice,
    '_give_rest': _apply_give_rest,
    '_draft_pick': _apply_draft_pick,
    '_tuck_choose_birds': _apply_tuck_choose_birds,
    '_tuck_hand': _apply_tuck_hand,
    '_tuck_tray': _apply_tuck_tray,
    'discard_cards': _apply_discard_cards,
    '_take_tray_cards': _apply_take_tray_cards,
    '_look_keep': _apply_look_keep,
    '_tray_reset_choice': _apply_tray_reset_choice,
    '_draw_tray_now': _apply_draw_tray_now,
    '_bonus_discard_first': _apply_bonus_discard_first,
    '_bonus_keep': _apply_bonus_keep,
    '_bonus_discard': _apply_bonus_discard,
    '_play_bird': _apply_play_bird,
    'move_bird': _apply_move_bird,
    'replace_bird': _apply_replace_bird,
    'copy_power': _apply_copy_power,
    'choose_player': _apply_choose_player,
    'choose_habitat': _apply_choose_habitat,
    'choose_option': _apply_choose_option,
    '_pink_use': _apply_pink_use,
}


# ---------------------------------------------------------------------------
# playing birds and paying costs
# ---------------------------------------------------------------------------
def _payment_items(bird: Dict) -> List[str]:
    items = []
    for food, count in bird['food']['fixed'].items():
        items.extend([food] * count)
    if bird['food']['choice']:
        items.append('choice')
    return items


def _token_ok(item: str, food: str, choice_options: List[str]) -> bool:
    if item == 'wild':
        return food in FOODS or food == NECTAR
    if item == 'choice':
        return food in choice_options or food == NECTAR
    if item == NECTAR:
        return food == NECTAR
    return food == item or food == NECTAR


def _can_pay(required: List[str], tokens: List[str], choice_options: List[str]) -> bool:
    if not required:
        return not tokens
    item, rest = required[0], required[1:]
    for food in sorted(set(tokens)):
        if _token_ok(item, food, choice_options):
            left = list(tokens)
            left.remove(food)
            if _can_pay(rest, left, choice_options):
                return True
    unique = [food for food in sorted(set(tokens)) if food != NECTAR]
    for index, first in enumerate(unique):
        for second in unique[index:]:
            if first == second and tokens.count(first) < 2:
                continue
            left = list(tokens)
            left.remove(first)
            left.remove(second)
            if _can_pay(rest, left, choice_options):
                return True
    return False


def _payment_ok(state: Dict, player: Dict, bird: Dict, spent: Dict[str, int],
                skip_items: int = 0, skip_food: Optional[str] = None) -> bool:
    for food, count in spent.items():
        if food not in ALL_FOODS or count > player['food'].get(food, 0):
            return False
    required = _payment_items(bird)
    if skip_food and skip_items:
        for _ in range(skip_items):
            if skip_food in required:
                required.remove(skip_food)
    tokens = []
    for food, count in spent.items():
        tokens.extend([food] * count)
    return _can_pay(required, tokens, bird['food']['choice'])


def auto_payment(state: Dict, player: Dict, bird: Dict) -> Optional[Dict[str, int]]:
    required = _payment_items(bird)
    have = dict(player['food'])
    spent: Dict[str, int] = {}
    unpaid = []
    nectar_ok = 'oceania' in state['sets']
    for item in required:
        if item == 'wild':
            options = list(FOODS) + ([NECTAR] if nectar_ok else [])
        elif item == 'choice':
            options = list(bird['food']['choice'])
        else:
            options = [item]
        picked = None
        for food in options + ([NECTAR] if nectar_ok else []):
            if have.get(food, 0) > 0:
                picked = food
                break
        if picked is None:
            unpaid.append(item)
            continue
        have[picked] -= 1
        spent[picked] = spent.get(picked, 0) + 1
    for _ in unpaid:
        for _ in range(2):
            candidates = [(count, food) for food, count in have.items() if count > 0 and food != NECTAR]
            if not candidates:
                return None
            count, food = max(candidates)
            have[food] -= 1
            spent[food] = spent.get(food, 0) + 1
    return spent


def auto_eggs(player: Dict, count: int) -> Optional[List[Dict]]:
    slots = sorted(_all_slots(player), key=lambda slot: -slot['eggs'])
    out = []
    left = count
    for slot in slots:
        if left <= 0:
            break
        take = min(left, slot['eggs'])
        if take > 0:
            out.append({'uid': slot['uid'], 'n': take})
            left -= take
    return out if left == 0 else None


def egg_cost_for(player: Dict, hab: str, bird_id: str, egg_discount: int = 0,
                 ignore_egg_cost: bool = False) -> Optional[int]:
    col = _first_empty_col(player, hab)
    if col is None:
        return None
    if ignore_egg_cost:
        return 0
    span = 1
    sideways = (_bird(bird_id).get('flags') or {}).get('sideways')
    if sideways and col + 1 < COLS and player['board'][hab][col + 1] is None:
        span = 2
    base = min(EGG_COST[col + index] for index in range(span))
    return max(0, base - egg_discount)


def _place_slot(state: Dict, pid: str, bird_id: str, hab: str, col: int, span: int = 1) -> Dict:
    player = _player(state, pid)
    state['slot_seq'] += 1
    uid = str(state['slot_seq'])
    slot = {'uid': uid, 'bird': bird_id, 'hab': hab, 'col': col, 'span': span,
            'eggs': 0, 'cached': {}, 'tucked': 0, 'double': False}
    player['slots'][uid] = slot
    for index in range(span):
        player['board'][hab][col + index] = uid
    bird = _bird(bird_id)
    if any(item.get('op') == 'count_double_goal' for item in bird['ops']):
        slot['double'] = True
    return slot


def _do_play_bird(state: Dict, pid: str, bird_id: Optional[str], hab: Optional[str],
                  pay: Optional[Dict], egg_discount: int = 0, ignore_egg_cost: bool = False,
                  source: str = 'action', alt: Optional[Dict] = None) -> Optional[Dict]:
    player = _player(state, pid)
    if bird_id not in player['hand'] or hab not in HABITATS:
        return None
    bird = _bird(bird_id)
    if hab not in bird['habitats']:
        return None
    flags = bird.get('flags') or {}
    alt = alt or {}
    if alt.get('kind') == 'on_top' and (flags.get('play_alt') or {}).get('kind') == 'on_top':
        victim = player['slots'].get(str(alt.get('uid')))
        if victim is None:
            return None
        col, span = victim['col'], victim.get('span', 1)
        _discard_card(state, victim['bird'])
        del player['slots'][victim['uid']]
        player['hand'].remove(bird_id)
        slot = _place_slot(state, pid, bird_id, hab, col, span)
        _after_play(state, pid, slot, source, run_power=True)
        return slot
    col = _first_empty_col(player, hab)
    if col is None:
        return None
    span = 1
    if flags.get('sideways') and col + 1 < COLS and player['board'][hab][col + 1] is None:
        span = 2
    egg_cost = 0 if ignore_egg_cost else max(0, min(EGG_COST[col + index] for index in range(span)) - egg_discount)
    pay = pay or {}
    spent = {}
    for food, count in (pay.get('food') or {}).items():
        if int(count) > 0:
            spent[food] = int(count)
    card_alt = alt.get('cards') if alt.get('kind') == 'cards_for_food' else None
    skip_items = 0
    skip_food = (flags.get('play_alt') or {}).get('food')
    if card_alt:
        if (flags.get('play_alt') or {}).get('kind') != 'cards_for_food':
            return None
        if any(card not in player['hand'] or card == bird_id for card in card_alt):
            return None
        skip_items = len(card_alt)
    if not _payment_ok(state, player, bird, spent, skip_items, skip_food):
        return None
    eggs = pay.get('eggs') or []
    if sum(int(entry.get('n', 0)) for entry in eggs) != egg_cost:
        return None
    for entry in eggs:
        slot = player['slots'].get(str(entry.get('uid')))
        if slot is None or int(entry.get('n', 0)) > slot['eggs']:
            return None
    player['hand'].remove(bird_id)
    for food, count in spent.items():
        player['food'][food] -= count
        if food == NECTAR:
            state['spent_nectar'][pid][hab] += count
    for entry in eggs:
        _player(state, pid)['slots'][str(entry['uid'])]['eggs'] -= int(entry['n'])
    slot = _place_slot(state, pid, bird_id, hab, col, span)
    if card_alt:
        for card in card_alt:
            if card in player['hand']:
                player['hand'].remove(card)
        _tuck_cards(state, pid, slot, list(card_alt))
    _after_play(state, pid, slot, source, run_power=True)
    return slot


def _after_play(state: Dict, pid: str, slot: Dict, source: str, run_power: bool = True) -> None:
    player = _player(state, pid)
    if source == 'action':
        player['cubes'] -= 1
        player['cubes_on_play'] += 1
        player['actions_used'].append('play_bird')
        state['active_habitat'] = slot['hab']
    _emit_trigger(state, 'play_in_habitat', player=pid, habitat=slot['hab'])
    bird = _bird(slot['bird'])
    steps = []
    if run_power and bird['power_color'] == 'white' and bird['ops']:
        steps.append({'op': '_use_power', 'slot_uid': slot['uid']})
    steps.append({'op': '_checkpoint'})
    if source == 'action':
        steps.append({'op': '_end_turn'})
    _push_ops(state, steps, {'player': pid})


# ---------------------------------------------------------------------------
# player mat actions
# ---------------------------------------------------------------------------
def _op_use_power(state, frame, op, ctx):
    slot = _player(state, ctx['player'])['slots'].get(op.get('slot_uid'))
    if slot is None:
        return
    bird = _bird(slot['bird'])
    if bird['needs_confirm'] or state['phase'] != 'playing':
        _ask(state, ctx, {'op': '_use_power', 'slot_uid': slot['uid']}, 'options',
             [{'value': 'use'}, {'value': 'skip'}], 1, 1, {'bird': slot['bird']})
        return
    _push_ops(state, bird['ops'], ctx, slot=slot['uid'])


def _apply_use_power(state, frame, op, ctx, answer):
    if (_answer_values(answer) or ['skip'])[0] != 'use':
        return
    slot = _player(state, ctx['player'])['slots'].get(op.get('slot_uid'))
    if slot is None:
        return
    _push_ops(state, _bird(slot['bird'])['ops'], ctx, slot=slot['uid'])


def _op_mat_reset(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    if _food_total(player) <= 0:
        return
    _ask(state, ctx, op, 'options', [{'value': 'reset'}, {'value': 'skip'}], 1, 1,
         {'cost': 1, 'habitat': op.get('habitat')})


def _apply_mat_reset(state, frame, op, ctx, answer):
    if (_answer_values(answer) or ['skip'])[0] != 'reset':
        return
    player = _player(state, ctx['player'])
    food = max(ALL_FOODS, key=lambda item: player['food'].get(item, 0))
    if player['food'].get(food, 0) <= 0:
        return
    player['food'][food] -= 1
    if food == NECTAR:
        state['spent_nectar'][ctx['player']][op.get('habitat')] += 1
    if op.get('target') == 'feeder':
        _roll_feeder(state)
    else:
        _reset_tray(state)


def _op_mat_take(state, frame, op, ctx):
    action = op['action']
    amount = int(op.get('amount', 1))
    if action == 'gain_food':
        inner = {'op': '_gain_feeder_one', 'foods': ['any'], 'n': amount, 'cache': None}
    elif action == 'lay_eggs':
        inner = {'op': '_lay_eggs_one', 'n': amount, 'target': 'any'}
    else:
        inner = {'op': '_draw_one', 'n': amount, 'src': 'any'}
    _push_ops(state, [inner, {'op': '_action_trigger', 'action': action, 'habitat': op.get('habitat')}], ctx)


def _op_action_trigger(state, frame, op, ctx):
    gained = sorted(set(_player(state, ctx['player'])['gained_types']))
    _emit_trigger(state, 'action', player=ctx['player'], action=op['action'],
                  habitat=op.get('habitat'), gained=gained)


def _op_mat_bonus(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    kind = op['kind']
    options = [{'value': 'skip'}]
    if kind == 'card_food' and player['hand']:
        options.append({'value': 'card'})
    if kind == 'food_egg' and _food_total(player) > 0:
        options.append({'value': 'food'})
    if kind == 'card_or_food_egg':
        if player['hand']:
            options.append({'value': 'card'})
        if _food_total(player) > 0:
            options.append({'value': 'food'})
    if kind == 'egg_card' and _eggs_in(player) > 0:
        options.append({'value': 'egg'})
    if kind == 'egg_or_nectar_card':
        if _eggs_in(player) > 0:
            options.append({'value': 'egg'})
        if player['food'].get(NECTAR, 0) > 0:
            options.append({'value': 'nectar'})
    if len(options) <= 1:
        return
    _ask(state, ctx, op, 'options', options, 1, 1, {'kind': kind})


def _apply_mat_bonus(state, frame, op, ctx, answer):
    choice = (_answer_values(answer) or ['skip'])[0]
    kind = op['kind']
    steps = []
    if choice == 'card':
        steps.append({'op': 'discard_cards', 'n': 1})
        if kind == 'card_food':
            steps.append({'op': '_gain_feeder_one', 'foods': ['any'], 'n': 1, 'cache': None})
        else:
            steps.append({'op': '_lay_eggs_one', 'n': 1, 'target': 'any'})
    elif choice == 'food':
        steps.append({'op': 'discard_food', 'foods': ['any'], 'n': 1})
        steps.append({'op': '_lay_eggs_one', 'n': 1, 'target': 'any'})
    elif choice == 'egg':
        steps.append({'op': 'discard_eggs', 'n': 1, 'target': 'any'})
        steps.append({'op': '_draw_one', 'n': 1, 'src': 'any'})
    elif choice == 'nectar':
        steps.append({'op': 'discard_food', 'foods': ['nectar'], 'n': 1})
        steps.append({'op': '_draw_one', 'n': 1, 'src': 'any'})
    if steps:
        _push_ops(state, steps, ctx)
    times = int(op.get('times', 1))
    if choice != 'skip' and times > 1:
        again = dict(op)
        again['times'] = times - 1
        _push_ops(state, [again], ctx)


def _op_activate_row(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    frames = []
    for slot in reversed(_row_slots(player, op['habitat'])):
        bird = _bird(slot['bird'])
        if bird['power_color'] != 'brown' or not bird['ops']:
            continue
        frames.append({'op': '_use_power', 'slot_uid': slot['uid']})
        frames.append({'op': '_checkpoint'})
    for item in reversed(frames):
        _push_ops(state, [item], ctx)


def _op_end_turn(state, frame, op, ctx):
    _process_triggers(state, ctx)
    player = _player(state, ctx['player'])
    _refill_tray(state)
    player['gained_types'] = []
    player['eot_step'] = int(player.get('eot_discard') or 0)
    player['eot_discard'] = 0
    _push_ops(state, [{'op': '_eot_discard'}, {'op': '_advance'}], ctx)


def _op_eot_discard(state, frame, op, ctx):
    player = _player(state, ctx['player'])
    count = min(int(player.get('eot_step') or 0), len(player['hand']))
    player['eot_step'] = 0
    if count <= 0:
        return
    _ask(state, ctx, {'op': 'discard_cards', 'n': count}, 'cards',
         [{'value': card} for card in player['hand']], count, count)


def _op_advance(state, frame, op, ctx):
    state['advance_ready'] = True


def _start_row_action(state: Dict, pid: str, action: str) -> None:
    hab = {'gain_food': 'forest', 'lay_eggs': 'grassland', 'draw_cards': 'wetland'}[action]
    player = _player(state, pid)
    mat = MATS[state['mat']][hab]
    index = min(_bird_count(player, hab), 5)
    player['cubes'] -= 1
    player['row_cubes'][hab] += 1
    player['actions_used'].append(action)
    state['active_habitat'] = hab
    steps = []
    if mat['reset'][index]:
        steps.append({'op': '_mat_reset', 'target': 'feeder' if hab == 'forest' else 'tray', 'habitat': hab})
    steps.append({'op': '_mat_take', 'action': action, 'habitat': hab, 'amount': mat['amount'][index]})
    if mat['bonus'][index]:
        steps.append({'op': '_mat_bonus', 'kind': mat['kind'], 'times': mat['bonus'][index], 'habitat': hab})
    steps.append({'op': '_checkpoint'})
    steps.append({'op': '_activate_row', 'habitat': hab})
    steps.append({'op': '_checkpoint'})
    steps.append({'op': '_end_turn'})
    _push_ops(state, steps, {'player': pid})


# ---------------------------------------------------------------------------
# turn, round and game flow
# ---------------------------------------------------------------------------
def _order_from(state: Dict, pid: str) -> List[str]:
    order = state['turn_order']
    start = order.index(pid) if pid in order else 0
    return order[start:] + order[:start]


def _next_turn(state: Dict) -> None:
    current = state['active']
    for pid in _order_from(state, current)[1:]:
        if _player(state, pid)['cubes'] > 0:
            state['active'] = pid
            player = _player(state, pid)
            player['pink_used'] = {}
            player['gained_types'] = []
            player['eot_discard'] = 0
            player['eot_step'] = 0
            return
    _begin_round_end(state)


def _begin_round_end(state: Dict) -> None:
    state['active'] = None
    ops = []
    for pid in _order_from(state, state['first_player']):
        for slot in _all_slots(_player(state, pid)):
            if _bird(slot['bird'])['power_color'] == 'teal' and _bird(slot['bird'])['ops']:
                ops.append({'op': '_use_power_for', 'slot_uid': slot['uid'], 'player': pid})
    ops.append({'op': '_round_end_tail'})
    state['phase'] = 'round_end_powers'
    _push_ops(state, ops, {'player': state['first_player']})


def _op_use_power_for(state, frame, op, ctx):
    slot = _player(state, op['player'])['slots'].get(op.get('slot_uid'))
    if slot is None:
        return
    bird = _bird(slot['bird'])
    local = dict(ctx)
    local.update(player=op['player'], slot=slot['uid'])
    if bird['needs_confirm']:
        _ask(state, local, {'op': '_use_power_for', 'slot_uid': slot['uid'], 'player': op['player']},
             'options', [{'value': 'use'}, {'value': 'skip'}], 1, 1, {'bird': slot['bird']})
        return
    _push_ops(state, bird['ops'], local)


def _apply_use_power_for(state, frame, op, ctx, answer):
    if (_answer_values(answer) or ['skip'])[0] != 'use':
        return
    slot = _player(state, op['player'])['slots'].get(op.get('slot_uid'))
    if slot is None:
        return
    local = dict(ctx)
    local.update(player=op['player'], slot=slot['uid'])
    _push_ops(state, _bird(slot['bird'])['ops'], local)


def _op_round_end_tail(state, frame, op, ctx):
    for pid in state['turn_order']:
        _player(state, pid)['food'][NECTAR] = 0
    round_no = state['round']
    goal_id = state['goals'][round_no - 1]
    if goal_id == 'no_goal':
        state['extra_cubes'] += 1
        state['goal_results'].append({'round': round_no, 'goal': goal_id, 'counts': {}, 'points': {}})
    else:
        result = score_round_goal(state, round_no)
        result['round'] = round_no
        state['goal_results'].append(result)
        for pid, points in result['points'].items():
            _player(state, pid)['goal_points'].append(points)
    for pid in state['turn_order']:
        player = _player(state, pid)
        player['cubes'] = 0
        player['row_cubes'] = {hab: 0 for hab in HABITATS}
        player['cubes_on_play'] = 0
        player['actions_used'] = []
    _reset_tray(state)
    state['phase'] = 'round_end'
    state['ready'] = []
    state['round_summary'] = state['goal_results'][-1]


def _start_round(state: Dict) -> None:
    state['round'] += 1
    order = state['turn_order']
    state['first_player'] = order[(order.index(state['first_player']) + 1) % len(order)]
    cubes = (8, 7, 6, 5)[state['round'] - 1] + state.get('extra_cubes', 0)
    for pid in order:
        player = _player(state, pid)
        player['cubes'] = cubes
        player['row_cubes'] = {hab: 0 for hab in HABITATS}
        player['cubes_on_play'] = 0
        player['actions_used'] = []
        player['pink_used'] = {}
        player['gained_types'] = []
        player['eot_discard'] = 0
        player['eot_step'] = 0
    state['active'] = state['first_player']
    state['phase'] = 'playing'
    state['ready'] = []
    state['round_summary'] = None


def _begin_game_end(state: Dict) -> None:
    ops = []
    for pid in _order_from(state, state['first_player']):
        for slot in _all_slots(_player(state, pid)):
            if _bird(slot['bird'])['power_color'] == 'yellow' and _bird(slot['bird'])['ops']:
                ops.append({'op': '_use_power_for', 'slot_uid': slot['uid'], 'player': pid})
    ops.append({'op': '_game_end_tail'})
    state['phase'] = 'game_end_powers'
    state['ready'] = []
    _push_ops(state, ops, {'player': state['first_player']})


def _op_game_end_tail(state, frame, op, ctx):
    state['nectar_points'] = score_nectar(state)
    rows = {pid: final_breakdown(state, pid) for pid in state['turn_order']}
    best = max(rows[pid]['total'] for pid in rows)
    leaders = [pid for pid in rows if rows[pid]['total'] == best]
    if len(leaders) > 1:
        food = max(rows[pid]['food_left'] for pid in leaders)
        leaders = [pid for pid in leaders if rows[pid]['food_left'] == food]
    state['winners'] = leaders
    state['final'] = rows
    state['phase'] = 'game_end'
    state['ready'] = []


def _settle(state: Dict) -> None:
    for _ in range(60):
        _run(state)
        if state['pending']:
            return
        if state['stack']:
            continue
        if state['advance_ready']:
            state['advance_ready'] = False
            if state['phase'] == 'playing':
                _next_turn(state)
                continue
        return


def _log(state: Dict, text: str) -> None:
    state['log'].append(text)
    if len(state['log']) > 60:
        del state['log'][:-60]


_OPS.update({
    '_use_power': _op_use_power,
    '_use_power_for': _op_use_power_for,
    '_mat_reset': _op_mat_reset,
    '_mat_take': _op_mat_take,
    '_action_trigger': _op_action_trigger,
    '_mat_bonus': _op_mat_bonus,
    '_activate_row': _op_activate_row,
    '_end_turn': _op_end_turn,
    '_eot_discard': _op_eot_discard,
    '_advance': _op_advance,
    '_round_end_tail': _op_round_end_tail,
    '_game_end_tail': _op_game_end_tail,
})

_APPLY.update({
    '_use_power': _apply_use_power,
    '_use_power_for': _apply_use_power_for,
    '_mat_reset': _apply_mat_reset,
    '_mat_bonus': _apply_mat_bonus,
})


# ---------------------------------------------------------------------------
# bot
# ---------------------------------------------------------------------------
def _food_needs(player: Dict) -> Dict[str, int]:
    need = {food: 0 for food in ALL_FOODS}
    for bid in player['hand'][:6]:
        for item in _payment_items(_bird(bid)):
            if item in need:
                need[item] += 1
            elif item == 'wild':
                need[NECTAR] += 1
    for food in ALL_FOODS:
        need[food] = max(0, need[food] - player['food'].get(food, 0))
    return need


def _card_value(bid: str) -> float:
    bird = _bird(bid)
    color = bird['power_color']
    power = 2.2 if color == 'brown' else 1.4 if color in ('white', 'pink', 'teal') else 0.8 if color == 'yellow' else 0.0
    return bird['points'] + power + 0.4 * _food_cost_total(bird)


def _bird_value(state: Dict, pid: str, bird: Dict, hab: str) -> float:
    player = _player(state, pid)
    value = _card_value(bird['id'])
    fake = {'bird': bird['id'], 'eggs': 0, 'tucked': 0}
    for bonus_id in player['bonus']:
        spec = BONUS[bonus_id]['scoring']
        if spec.get('count') and spec['count'] != 'hand' and _bonus_match(fake, player, spec['count']):
            value += 1.5
    goal = GOAL_SIDES[state['goals'][state['round'] - 1]]['rule']
    if goal['type'] == 'birds_in' and goal.get('habitat') == hab:
        value += 1.2
    if goal['type'] in ('nest_birds_with_eggs', 'eggs_in_nest') and _nest_match(bird, goal['nest']):
        value += 0.8
    if goal['type'] == 'birds_worth':
        if ('gt' in goal and bird['points'] > goal['gt']) or ('lte' in goal and bird['points'] <= goal['lte']):
            value += 0.8
    if goal['type'] == 'total_birds':
        value += 0.8
    if goal['type'] == 'power_color' and _power_color(bird) == goal['color']:
        value += 0.6
    return value


def _best_play(state: Dict, pid: str, candidates: Optional[List[str]] = None,
               habitat: Optional[str] = None, egg_discount: int = 0,
               ignore_egg_cost: bool = False) -> Optional[Tuple]:
    player = _player(state, pid)
    best = None
    for bid in (candidates if candidates is not None else player['hand']):
        bird = _bird(bid)
        rows = [habitat] if habitat and habitat in bird['habitats'] else bird['habitats']
        for hab in rows:
            cost = egg_cost_for(player, hab, bid, egg_discount, ignore_egg_cost)
            if cost is None or _eggs_in(player) < cost:
                continue
            spent = auto_payment(state, player, bird)
            if spent is None:
                continue
            eggs = auto_eggs(player, cost)
            if eggs is None:
                continue
            value = _bird_value(state, pid, bird, hab) - 0.5 * sum(spent.values()) - 0.4 * cost
            if best is None or value > best[0]:
                best = (value, bid, hab, spent, eggs)
    return best


def _bot_row_scores(state: Dict, pid: str) -> Dict[str, float]:
    player = _player(state, pid)
    round_no = state['round']
    need_food = sum(_food_needs(player).values())
    eggs_needed = 0
    for bid in player['hand'][:5]:
        for hab in _bird(bid)['habitats']:
            cost = egg_cost_for(player, hab, bid)
            if cost is not None and cost > _eggs_in(player):
                eggs_needed += 1
                break
    goal = GOAL_SIDES[state['goals'][round_no - 1]]['rule']
    return {
        'gain_food': 2.2 * min(need_food, 3) + (1.5 if round_no == 1 else 0.0)
                     + (0.8 if _bird_count(player, 'forest') else 0.0),
        'lay_eggs': 1.6 * min(eggs_needed, 2) + (2.0 if goal['type'].startswith('egg') else 0.0)
                    + (1.2 if round_no >= 3 else 0.0) + (0.6 if _bird_count(player, 'grassland') else 0.0),
        'draw_cards': (2.5 if len(player['hand']) <= 1 else 1.3 if len(player['hand']) <= 3 else 0.2)
                      + (1.5 if goal['type'] == 'cards_in_hand' else 0.0),
    }


def _bot_turn(state: Dict, pid: str) -> Dict:
    scores = _bot_row_scores(state, pid)
    action = max(scores, key=lambda key: scores[key])
    best = _best_play(state, pid)
    if best is not None and (best[0] >= scores[action] - 0.5 or state['round'] >= 3 or len(_player(state, pid)['hand']) >= 4):
        return {'type': 'action', 'action': 'play_bird', 'bird': best[1], 'habitat': best[2],
                'pay': {'food': best[3], 'eggs': best[4]}, 'step': state['step']}
    return {'type': 'action', 'action': action, 'step': state['step']}


def _bot_setup(state: Dict, pid: str) -> Dict:
    player = _player(state, pid)
    ranked = sorted(player['setup_birds'],
                    key=lambda bid: -(_card_value(bid) - 0.9 * _food_cost_total(_bird(bid))))
    keep = ranked[:2]
    useful = {}
    for bid in keep:
        for item in _payment_items(_bird(bid)):
            useful[item] = useful.get(item, 0) + 1
    foods = sorted(FOODS, key=lambda food: (useful.get(food, 0), player['food'].get(food, 0)))
    discard = foods[:len(keep)]
    fake_player = dict(player)
    fake_player['hand'] = list(keep)
    bonus = player['setup_bonus'][0]
    best_score = -1
    for bonus_id in player['setup_bonus']:
        spec = BONUS[bonus_id]['scoring']
        score = 0
        for bid in keep:
            fake = {'bird': bid, 'eggs': 0, 'tucked': 0}
            if spec.get('count') and spec['count'] != 'hand' and _bonus_match(fake, fake_player, spec['count']):
                score += 1
        if score > best_score:
            best_score = score
            bonus = bonus_id
    return {'birds': keep, 'food': discard, 'bonus': bonus}


def _bot_should_use(state: Dict, prompt: Dict) -> bool:
    data = prompt.get('data') or {}
    bid = data.get('bird') or (prompt.get('source') or {}).get('bird')
    if not bid or bid not in BIRDS:
        return True
    ops = BIRDS[bid]['ops']
    names = set()

    def walk(items):
        for item in items:
            names.add(item.get('op'))
            for key in ('then', 'else', 'on_true', 'on_false', 'both', 'target_ops', 'self_ops', 'on_success'):
                if isinstance(item.get(key), list):
                    walk(item[key])

    walk(ops)
    player = _player(state, prompt['player'])
    if names & {'draw', 'gain_food', 'lay_eggs', 'cache_food', 'bonus', 'gain_all_feeder'}:
        return True
    if names & {'discard_food', 'discard_eggs', 'discard_cards', 'tuck'}:
        return _food_total(player) >= 4 or _eggs_in(player) >= 3 or len(player['hand']) >= 4
    return True


def _bot_answer(state: Dict, prompt: Dict) -> Optional[Dict]:
    style = prompt['style']
    pid = prompt['player']
    player = _player(state, pid)
    options = prompt['options']
    data = prompt.get('data') or {}
    op_name = prompt.get('op')
    need = _food_needs(player)
    if style == 'options':
        values = [str(option['value']) for option in options]
        if 'use' in values and 'skip' in values:
            return {'values': ['use' if _bot_should_use(state, prompt) else 'skip']}
        if data.get('labels'):
            return {'values': [options[0]['value']]}
        if 'kind' in data:
            for choice in ('card', 'egg', 'nectar', 'food', 'skip'):
                if choice in values:
                    if choice == 'card' and len(player['hand']) < 3:
                        continue
                    if choice == 'food' and _food_total(player) < 3:
                        continue
                    if choice == 'egg' and _eggs_in(player) < 2:
                        continue
                    return {'values': [choice]}
            return {'values': ['skip']}
        if 'cost' in data:
            return {'values': ['reset' if _food_total(player) >= 4 else 'skip']}
        if 'reroll' in values:
            return {'values': ['reroll']}
        if 'cache' in values:
            return {'values': ['cache' if state['round'] >= 3 else 'keep']}
        if 'tuck' in values and 'hand' in values:
            return {'values': ['hand']}
        if 'reset' in values and 'leave' in values:
            return {'values': ['leave']}
        return {'values': [options[0]['value']]}
    if style == 'dice':
        ranked = sorted(options, key=lambda option: (-need.get(option['food'], 0), option['value']))
        return {'values': [option['value'] for option in ranked[:prompt['max']]]}
    if style == 'food_types':
        if op_name in ('discard_food', 'trade_food'):
            ranked = sorted(options, key=lambda option: (need.get(option['value'], 0), option['value']))
        else:
            ranked = sorted(options, key=lambda option: (-need.get(option['value'], 0), option['value']))
        return {'values': [ranked[0]['value']]}
    if style == 'food_counts':
        available = data.get('available') or {}
        order = sorted(available, key=lambda food: (need.get(food, 0), -available[food]))
        counts = {}
        left = prompt['max']
        for food in order:
            take = min(left, int(available.get(food, 0)))
            if take > 0:
                counts[food] = take
                left -= take
            if left <= 0:
                break
        return {'counts': counts}
    if style == 'cards':
        if op_name in ('discard_cards', '_tuck_hand'):
            ranked = sorted(options, key=lambda option: _card_value(option['value']))
        else:
            ranked = sorted(options, key=lambda option: -_card_value(option['value']))
        low = prompt['min']
        return {'values': [option['value'] for option in ranked[:max(low, min(prompt['max'], len(ranked)))]]}
    if style == 'bonus':
        ranked = sorted(options, key=lambda option: -score_bonus(state, pid, option['value']))
        return {'values': [option['value'] for option in ranked[:max(1, prompt['max'])]]}
    if style == 'draw_cards':
        ranked = sorted(options, key=lambda option: (0 if option['value'] == 'deck' else -_card_value(option['card'])))
        return {'values': [option['value'] for option in ranked[:prompt['max']]]}
    if style == 'players':
        others = [option['value'] for option in options if option['value'] != pid]
        if not others:
            return {'values': [options[0]['value']]}
        best = max(others, key=lambda other: (_food_total(_player(state, other)), len(_player(state, other)['hand'])))
        return {'values': [best]}
    if style == 'habitats':
        best = max(options, key=lambda option: _bird_count(player, option['value']))
        return {'values': [best['value']]}
    if style == 'birds':
        ranked = sorted(options, key=lambda option: (option.get('eggs', 0) * -1, option.get('col', 0)))
        return {'values': [option['value'] for option in ranked[:max(1, prompt['max'])]]}
    if style == 'egg_lay':
        total = min(int(data.get('total', prompt['max'])), prompt['max'])
        slots = sorted(options, key=lambda option: -option.get('room', 0))
        items = []
        left = total
        for option in slots:
            take = min(left, int(option.get('room', 0)))
            if take > 0:
                items.append({'uid': option['value'], 'n': take})
                left -= take
            if left <= 0:
                break
        return {'items': items}
    if style == 'egg_discard':
        slots = sorted(options, key=lambda option: -option.get('eggs', 0))
        items = []
        left = prompt['max'] if not data.get('all') else 99
        for option in slots[:int(data.get('max_birds', 99))]:
            take = min(left, int(option.get('eggs', 0)))
            if take > 0:
                items.append({'uid': option['value'], 'n': take})
                left -= take
            if left <= 0:
                break
        return {'items': items}
    if style == 'play':
        best = _best_play(state, pid, [option['value'] for option in options],
                          data.get('habitat') if data.get('habitat') in HABITATS else None,
                          int(data.get('egg_discount', 0)), bool(data.get('ignore_egg_cost')))
        if best is None:
            return None
        return {'bird': best[1], 'habitat': best[2], 'pay': {'food': best[3], 'eggs': best[4]}}
    return {'values': [options[0]['value']]} if options else None


# ---------------------------------------------------------------------------
# game module
# ---------------------------------------------------------------------------
def _catalog() -> Dict:
    keep = ('id', 'name', 'name_zh', 'sci', 'set', 'habitats', 'food', 'points', 'nest', 'eggs',
            'wingspan', 'facing', 'predator', 'flocking', 'bonus', 'bonus_power', 'power_color',
            'power_text', 'power_zh', 'fact', 'fact_zh', 'flags')
    credits = {}
    credits_path = ASSETS / 'photo_credits.json'
    if credits_path.exists():
        try:
            credits = {row['id']: row for row in json.loads(credits_path.read_text())
                       if isinstance(row, dict) and row.get('id')}
        except Exception:
            credits = {}
    return {
        'credits': credits,
        'birds': [{key: bird[key] for key in keep} for bird in BIRDS.values()],
        'bonus': list(BONUS.values()),
        'goals': GOAL_SIDES,
        'tiles': GOAL_TILES,
        'habitats': list(HABITATS),
        'foods': list(ALL_FOODS),
        'mats': MATS,
        'egg_cost': list(EGG_COST),
        'green_goal_points': [list(row) for row in GREEN_GOAL_POINTS],
    }


async def wingspan_catalog() -> Dict:
    return _catalog()


def _register_routes(app) -> None:
    app.add_api_route('/api/wingspan/catalog', wingspan_catalog, methods=['GET'])


def _begin_play(state: Dict) -> None:
    state['round'] = 1
    for pid in state['turn_order']:
        player = state['players'][pid]
        player['cubes'] = 8
        player['row_cubes'] = {hab: 0 for hab in HABITATS}
        player['cubes_on_play'] = 0
        player['actions_used'] = []
        player['pink_used'] = {}
        player['gained_types'] = []
    state['active'] = state['first_player']
    state['phase'] = 'playing'


def _validate_answer(prompt: Dict, answer: Any) -> Optional[str]:
    style = prompt['style']
    options = prompt['options']
    allowed = {str(option['value']) for option in options}
    if style == 'play':
        if not isinstance(answer, dict) or answer.get('bird') not in allowed:
            return 'Choose a bird to play'
        return None
    if style in ('egg_lay', 'egg_discard'):
        items = _answer_items(answer)
        total = 0
        for item in items:
            if str(item.get('uid')) not in allowed:
                return 'Invalid bird selection'
            total += int(item.get('n', 1) or 0)
        if total < prompt['min'] or total > prompt['max']:
            return 'Choose the right number of eggs'
        return None
    if style == 'food_counts':
        counts = _answer_counts(answer)
        available = (prompt.get('data') or {}).get('available') or {}
        total = sum(counts.values())
        if total < prompt['min'] or total > prompt['max']:
            return 'Choose the right amount of food'
        for food, count in counts.items():
            if count > available.get(food, 0):
                return 'Not enough food of that type'
        return None
    values = _answer_values(answer)
    if style in ('options', 'food_types', 'players', 'habitats'):
        if len(values) != 1 or str(values[0]) not in allowed:
            return 'Choose one of the options'
        return None
    if len(values) < prompt['min'] or len(values) > prompt['max']:
        return 'Choose between ' + str(prompt['min']) + ' and ' + str(prompt['max']) + ' options'
    if any(str(value) not in allowed for value in values):
        return 'Invalid selection'
    if len({str(value) for value in values}) != len(values):
        return 'Choose distinct options'
    return None


def _handle_setup(state: Dict, pid: str, action: Dict) -> Optional[str]:
    player = _player(state, pid)
    if state['phase'] != 'setup' or player['setup_done']:
        return 'Setup is already complete'
    keep = [bid for bid in (action.get('birds') or []) if bid in player['setup_birds']]
    if len(keep) != len(set(keep)) or len(keep) > 5:
        return 'Choose up to 5 distinct birds'
    foods = [food for food in (action.get('food') or []) if food in FOODS]
    if len(foods) != len(keep) or len(set(foods)) != len(foods):
        return 'Discard one food token for each bird you keep'
    bonus = action.get('bonus')
    if bonus not in player['setup_bonus']:
        return 'Choose one bonus card'
    for bid in player['setup_birds']:
        if bid in keep:
            player['hand'].append(bid)
        else:
            _discard_card(state, bid)
    for food in foods:
        player['food'][food] = max(0, player['food'][food] - 1)
    for bonus_id in player['setup_bonus']:
        if bonus_id == bonus:
            player['bonus'].append(bonus_id)
        else:
            state['bonus_discard'].append(bonus_id)
    player['setup_done'] = True
    if all(entry['setup_done'] for entry in state['players'].values()):
        _begin_play(state)
    return None


def _handle_action(state: Dict, pid: str, action: Dict) -> Optional[str]:
    if state['phase'] != 'playing' or state['active'] != pid:
        return 'It is not your turn'
    if state['pending'] or state['stack']:
        return 'Finish the current decision first'
    kind = action.get('action')
    if kind in ('gain_food', 'lay_eggs', 'draw_cards'):
        if _player(state, pid)['cubes'] <= 0:
            return 'No action cubes left'
        _start_row_action(state, pid, kind)
        return None
    if kind == 'play_bird':
        if _do_play_bird(state, pid, action.get('bird'), action.get('habitat'),
                         action.get('pay'), source='action', alt=action.get('alt')) is None:
            return 'You cannot play that bird that way'
        return None
    return 'Unknown action'


def _handle_resolve(state: Dict, pid: str, action: Dict) -> Optional[str]:
    prompt_id = action.get('prompt')
    prompt = next((entry for entry in state['pending'] if entry['id'] == prompt_id), None)
    if prompt is None:
        return 'That prompt is no longer available'
    if prompt['player'] != pid:
        return 'That decision belongs to another player'
    answer = action.get('answer')
    error = _validate_answer(prompt, answer)
    if error:
        return error
    state['answers'][str(prompt_id)] = answer
    state['pending'] = [entry for entry in state['pending'] if entry['id'] != prompt_id]
    return None


def _handle_next_round(state: Dict, pid: str) -> Optional[str]:
    if state['phase'] != 'round_end':
        return 'The round is not over yet'
    if pid not in state['ready']:
        state['ready'].append(pid)
    if len(state['ready']) == len(state['turn_order']):
        if state['round'] >= 4:
            _begin_game_end(state)
        else:
            _start_round(state)
    return None


def _handle_confirm_end(state: Dict, pid: str) -> Optional[str]:
    if state['phase'] != 'game_end':
        return 'The game is not over yet'
    if pid not in state['ready']:
        state['ready'].append(pid)
    if len(state['ready']) == len(state['turn_order']):
        state['game_over'] = True
    return None


def _slot_view(slot: Dict) -> Dict:
    return {'uid': slot['uid'], 'bird': slot['bird'], 'hab': slot['hab'], 'col': slot['col'],
            'span': slot.get('span', 1), 'eggs': slot['eggs'], 'cached': dict(slot['cached']),
            'tucked': slot['tucked'], 'double': slot.get('double', False)}


class WingspanGame:
    game_id = 'wingspan'
    min_players = 1
    max_players = 5
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility='type',
        active_game_guard='unfinished',
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
        register_routes=_register_routes,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError('Wingspan needs a valid configuration')
        ordered = sorted(players, key=lambda entry: entry.get('seat', 0))
        ids = [entry['player_id'] for entry in ordered]
        if not 1 <= len(ids) <= 5 or len(set(ids)) != len(ids):
            raise ValueError('Wingspan needs 1-5 distinct players')
        sets = config.get('sets') or {}
        enabled = [name for name in ('base', 'europe', 'oceania') if sets.get(name, name == 'base')]
        if 'base' not in enabled:
            enabled.insert(0, 'base')
        rng = random.Random(config.get('seed'))
        bird_ids = [bird['id'] for bird in BIRDS.values() if bird['set'] in enabled]
        rng.shuffle(bird_ids)
        bonus_ids = [card['id'] for card in BONUS.values() if card['set'] in enabled]
        rng.shuffle(bonus_ids)
        tiles = [tile for tile in GOAL_TILES if tile['set'] in enabled]
        rng.shuffle(tiles)
        goals = [rng.choice(tiles[index]['sides'])['id'] for index in range(min(4, len(tiles)))]
        mat = config.get('mat', 'auto')
        if mat == 'auto':
            mat = 'oceania' if 'oceania' in enabled else 'base'
        dice = [list(BASE_DIE)] * 5
        if 'oceania' in enabled:
            dice = [list(BASE_DIE)] * 3 + [list(NECTAR_DIE)] * 2
        state = {
            'game_id': 'wingspan', 'phase': 'setup', 'round': 1, 'step': 0,
            'config': copy.deepcopy(config), 'sets': enabled, 'mat': mat,
            'goal_board': config.get('goal_board', 'green'),
            'player_meta': copy.deepcopy(ordered), 'turn_order': ids,
            'active': None, 'first_player': rng.choice(ids),
            'players': {}, 'feeder': [], 'dice': dice,
            'deck': bird_ids, 'discard': [], 'tray': [None, None, None],
            'bonus_deck': bonus_ids, 'bonus_discard': [], 'goals': goals, 'goal_results': [],
            'spent_nectar': {pid: {hab: 0 for hab in HABITATS} for pid in ids},
            'tucked': [], 'pending': [], 'answers': {}, 'stack': [], 'triggers': [],
            'prompt_seq': 0, 'slot_seq': 0, 'log': [], 'ready': [],
            'advance_ready': False, 'extra_cubes': 0, 'active_habitat': None,
            'game_over': False, 'winners': [], 'final': None,
            'round_summary': None, 'nectar_points': None,
        }
        state['rng'] = [0, [], None]
        _save_rng(state, rng)
        for pid in ids:
            food = _empty_food()
            for item in FOODS:
                food[item] = 1
            if 'oceania' in enabled:
                food[NECTAR] = 1
            state['players'][pid] = {
                'hand': [], 'bonus': [], 'food': food,
                'board': {hab: [None] * COLS for hab in HABITATS}, 'slots': {},
                'cubes': 0, 'row_cubes': {hab: 0 for hab in HABITATS}, 'cubes_on_play': 0,
                'actions_used': [], 'pink_used': {}, 'gained_types': [],
                'eot_discard': 0, 'eot_step': 0, 'goal_points': [],
                'setup_done': False, 'setup_birds': [], 'setup_bonus': [],
            }
        for pid in ids:
            player = state['players'][pid]
            player['setup_birds'] = [bird_ids.pop() for _ in range(5)]
            player['setup_bonus'] = [bonus_ids.pop() for _ in range(2)]
        _refill_tray(state)
        _roll_feeder(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, pid: str) -> List[str]:
        if pid not in state['players'] or state.get('game_over'):
            return []
        phase = state['phase']
        if phase == 'setup':
            return [] if state['players'][pid]['setup_done'] else ['setup']
        if any(entry['player'] == pid for entry in state['pending']):
            return ['resolve']
        if phase == 'playing':
            if state['active'] == pid and not state['pending'] and not state['stack']:
                return ['action']
            return []
        if phase in ('round_end_powers', 'game_end_powers'):
            return []
        if phase == 'round_end':
            return [] if pid in state.get('ready', []) else ['next_round']
        if phase == 'game_end':
            return [] if pid in state.get('ready', []) else ['confirm_end']
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], 'Invalid action'
        if action['step'] != state['step']:
            return [], 'This decision is no longer available'
        if player_id not in state['players']:
            return [], 'Unknown player'
        kind = action['type']
        if kind == 'setup':
            error = _handle_setup(state, player_id, action)
        elif kind == 'action':
            error = _handle_action(state, player_id, action)
        elif kind == 'resolve':
            error = _handle_resolve(state, player_id, action)
        elif kind == 'next_round':
            error = _handle_next_round(state, player_id)
        else:
            error = _handle_confirm_end(state, player_id)
        if error:
            return [], error
        state['step'] += 1
        _settle(state)
        return [{'type': 'wingspan:action', 'player': player_id, 'action': kind}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        phase = state['phase']
        players = []
        for meta in state['player_meta']:
            pid = meta['player_id']
            player = state['players'][pid]
            players.append({
                **meta,
                'food': dict(player['food']),
                'board': {hab: list(player['board'][hab]) for hab in HABITATS},
                'slots': {uid: _slot_view(slot) for uid, slot in player['slots'].items()},
                'hand_count': len(player['hand']),
                'hand': list(player['hand']) if pid == viewer_id else [],
                'bonus': list(player['bonus']) if pid == viewer_id or phase == 'game_end' else [],
                'bonus_count': len(player['bonus']),
                'cubes': player['cubes'], 'row_cubes': dict(player['row_cubes']),
                'cubes_on_play': player['cubes_on_play'], 'goal_points': list(player['goal_points']),
                'spent_nectar': dict(state['spent_nectar'][pid]),
                'setup_done': player['setup_done'],
                'setup_birds': list(player['setup_birds']) if pid == viewer_id and phase == 'setup' else [],
                'setup_bonus': list(player['setup_bonus']) if pid == viewer_id and phase == 'setup' else [],
                'ready': pid in state.get('ready', []),
            })
        goal_id = state['goals'][min(state['round'], 4) - 1]
        return {
            'game_id': 'wingspan', 'phase': phase, 'round': state['round'], 'step': state['step'],
            'you': viewer_id, 'turn_order': list(state['turn_order']),
            'active': state['active'], 'first_player': state['first_player'],
            'mat': state['mat'], 'goal_board': state['goal_board'], 'sets': list(state['sets']),
            'goals': list(state['goals']), 'goal_results': state['goal_results'],
            'goal_counts': {pid: goal_count(state, pid, goal_id) for pid in state['turn_order']},
            'round_summary': state.get('round_summary'),
            'feeder': list(state['feeder']), 'dice_out': _dice_outside(state),
            'deck_count': len(state['deck']), 'discard_count': len(state['discard']),
            'tray': list(state['tray']),
            'bonus_deck_count': len(state['bonus_deck']), 'bonus_discard_count': len(state['bonus_discard']),
            'players': players,
            'prompts': [entry for entry in state['pending'] if entry['player'] == viewer_id],
            'pending_players': sorted({entry['player'] for entry in state['pending']}),
            'legal_actions': WingspanGame.get_legal_actions(state, viewer_id),
            'ready': list(state.get('ready', [])),
            'log': state['log'][-20:],
            'winners': state.get('winners', []), 'final': state.get('final'),
            'game_over': state.get('game_over', False),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = WingspanGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        if kind == 'resolve':
            prompt = next(entry for entry in state['pending'] if entry['player'] == bot_id)
            answer = _bot_answer(state, prompt)
            if answer is None:
                return None
            return {'type': 'resolve', 'step': state['step'], 'prompt': prompt['id'], 'answer': answer}
        if kind == 'setup':
            payload = _bot_setup(state, bot_id)
            payload.update(type='setup', step=state['step'])
            return payload
        if kind in ('next_round', 'confirm_end'):
            return {'type': kind, 'step': state['step']}
        return _bot_turn(state, bot_id)

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
