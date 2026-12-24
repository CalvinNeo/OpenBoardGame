"""Tower Tongues (塔语): a pure-text language decipherment game.

One match teaches one invented script. Players read fragments whose interlinear
glosses are only partly filled in and reconstruct every glyph from shared
roots, affix marks, word order, the position of the negator and stroke counts.
Confirmed glyphs auto-translate everywhere. Three translation gates test
comprehension and end with the player writing a reply in the language.

The puzzle is generated from a seed and guarded by a constraint solver: the
server only accepts a layout when propagation over the visible clues (given
glosses, word-class affixes, root families, negator position, numeral strokes)
leaves exactly one meaning for every glyph.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import random
import re
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

ASSET_DIR = Path(__file__).resolve().parent / "assets" / "tower_tongues"
SHAPES: List[Dict] = json.loads((ASSET_DIR / "shapes.json").read_text(encoding="utf-8"))["shapes"]
PACKS: Dict[str, Dict] = json.loads((ASSET_DIR / "packs.json").read_text(encoding="utf-8"))

GAME_ID = "tower_tongues"
MAX_PLAYERS = 4
LENGTHS = (12, 16)
DIFFICULTIES = ("easy", "standard", "hard")
BASE_FRAGMENTS = {12: 6, 16: 8}
BONUS_FRAGMENTS = {12: 1, 16: 2}
GLOSS_RATIO = {"easy": 0.75, "standard": 0.5, "hard": 0.25}
DISTRACTOR_CLUSTERS = {"easy": 0, "standard": 2, "hard": 3}
GATE_RATIOS = (0.5, 0.7, 0.85)
SCORE_VERIFY = 2
SCORE_FAIL = -1
SCORE_GATE_FIRST = 3
SCORE_GATE_RETRY = 1
SCORE_FINISH = 10
HINT_COST = {1: 1, 2: 2, 3: 3}
CATEGORY_ORDER = ("noun", "verb", "place", "person", "func", "num")
CATEGORY_LABEL = {
    "noun": {"zh": "名词", "en": "noun"},
    "verb": {"zh": "动词", "en": "verb"},
    "place": {"zh": "地点", "en": "place"},
    "person": {"zh": "人物", "en": "person"},
    "func": {"zh": "虚词", "en": "function word"},
    "num": {"zh": "数词", "en": "numeral"},
}
MAX_LOG = 60
MAX_MEMO = 40

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "pack": {"enum": sorted(PACKS)},
        "length": {"enum": list(LENGTHS)},
        "difficulty": {"enum": list(DIFFICULTIES)},
        "share_verified": {"type": "boolean"},
        "seed": {"type": ["integer", "string"]},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["read_fragment", "note", "verify_page", "answer_gate", "hint", "confirm_end"]},
        "step": {"type": "integer"},
        "fragment": {"type": "string", "maxLength": 16},
        "page": {"type": "integer", "minimum": 0},
        "glyph": {"type": "string", "maxLength": 16},
        "concept": {"type": "string", "maxLength": 32},
        "memo": {"type": "string", "maxLength": 80},
        "mapping": {
            "type": "object",
            "additionalProperties": {"type": "string", "maxLength": 32},
            "maxProperties": 8,
        },
        "gate": {"type": "string", "maxLength": 16},
        "option": {"type": "integer", "minimum": 0},
        "token": {"type": "string", "maxLength": 16},
        "tokens": {"type": "array", "items": {"type": "string", "maxLength": 16}, "maxItems": 8},
        "level": {"type": "integer", "minimum": 1, "maximum": 3},
    },
    "required": ["type"],
    "additionalProperties": False,
}

FRAME_TEMPLATES = (
    {"id": "avop", "roles": ("agent", "verb", "patient", "place"), "weight": 4},
    {"id": "anvop", "roles": ("agent", "neg", "verb", "patient", "place"), "weight": 3},
    {"id": "anvo", "roles": ("agent", "neg", "verb", "patient"), "weight": 3},
    {"id": "avon", "roles": ("agent", "verb", "patient", "num"), "weight": 3},
    {"id": "avonp", "roles": ("agent", "verb", "patient", "num", "place"), "weight": 2},
    {"id": "avo", "roles": ("agent", "verb", "patient"), "weight": 2},
    {"id": "avp", "roles": ("agent", "verb", "place"), "weight": 2},
    {"id": "anv", "roles": ("agent", "neg", "verb"), "weight": 1},
    {"id": "av", "roles": ("agent", "verb"), "weight": 1},
)


# ---------------------------------------------------------------- generation


def _normalize_seed(raw: object) -> int:
    if raw is None:
        return random.SystemRandom().randint(1, 2 ** 31 - 1)
    if isinstance(raw, bool):
        raise ValueError("seed must be an integer or a string")
    if isinstance(raw, int):
        return raw
    digest = hashlib.sha1(str(raw).encode("utf-8")).hexdigest()
    return int(digest[:8], 16)


def _in_play(pack: Dict, length: int) -> Tuple[Dict[str, Dict], List[str]]:
    spec = pack["lengths"].get(str(length))
    if spec is None:
        raise ValueError(f"unsupported length: {length}")
    clusters = {cluster["id"]: cluster for cluster in pack["clusters"]}
    concepts: Dict[str, Dict] = {}
    order: List[str] = []
    for cluster_id in spec["clusters"]:
        for word in clusters[cluster_id]["words"]:
            entry = dict(word)
            entry["cluster"] = cluster_id
            concepts[word["id"]] = entry
            order.append(word["id"])
    for word in pack["functions"]:
        if word["id"] in spec["functions"]:
            entry = dict(word)
            entry["cluster"] = f"func:{word['id']}"
            concepts[word["id"]] = entry
            order.append(word["id"])
    for word in pack["numerals"]:
        if word["id"] in spec["numerals"]:
            entry = dict(word)
            entry["cluster"] = f"num:{word['id']}"
            concepts[word["id"]] = entry
            order.append(word["id"])
    return concepts, order


def _build_bank(pack: Dict, length: int, difficulty: str, rng: random.Random) -> Dict[str, Dict]:
    bank, _ = _in_play(pack, length)
    count = DISTRACTOR_CLUSTERS[difficulty]
    if count:
        chosen = rng.sample(pack["distractors"], min(count, len(pack["distractors"])))
        for cluster in chosen:
            for word in cluster["words"]:
                entry = dict(word)
                entry["cluster"] = cluster["id"]
                entry["distractor"] = True
                bank[word["id"]] = entry
    return bank


def _assign_glyphs(order: Sequence[str], concepts: Dict[str, Dict], rng: random.Random) -> Tuple[Dict[str, Dict], Dict[str, str]]:
    shuffled = list(order)
    rng.shuffle(shuffled)
    truth = {f"g{index:02d}": cid for index, cid in enumerate(shuffled, start=1)}
    shapes = list(range(len(SHAPES)))
    rng.shuffle(shapes)
    family_shape: Dict[str, int] = {}
    glyphs: Dict[str, Dict] = {}
    cursor = 0
    for gid, cid in truth.items():
        concept = concepts[cid]
        cat = concept["cat"]
        info: Dict[str, object] = {"cat": cat}
        if cat == "num":
            info["strokes"] = concept["strokes"]
            info["ring"] = bool(concept.get("ring"))
        else:
            family = f"func:{cid}" if cat == "func" else concept["cluster"]
            if family not in family_shape:
                family_shape[family] = shapes[cursor]
                cursor += 1
            info["shape"] = family_shape[family]
        glyphs[gid] = info
    return glyphs, truth


def _role_pools(pack: Dict, concepts: Dict[str, Dict], order: Sequence[str]) -> Dict[str, List[str]]:
    pools: Dict[str, List[str]] = {role: [] for role in ("agent", "verb", "patient", "place", "num", "neg")}
    subjects = set(pack.get("subject_functions", ()))
    negators = set(pack.get("negators", ()))
    for cid in order:
        concept = concepts[cid]
        cat = concept["cat"]
        if cat == "func":
            if cid in subjects:
                pools["agent"].append(cid)
            if cid in negators:
                pools["neg"].append(cid)
        elif cat == "person":
            pools["agent"].append(cid)
        elif cat in ("verb", "noun", "place", "num"):
            pools[{"verb": "verb", "noun": "patient", "place": "place", "num": "num"}[cat]].append(cid)
    return pools


def _required_seen(cat: str) -> int:
    # Numerals show their value as strokes, so one sighting is enough evidence.
    return 1 if cat == "num" else 2


def _template_usable(template: Dict, pools: Dict[str, List[str]], concepts: Dict[str, Dict]) -> bool:
    for role in template["roles"]:
        if not pools[role]:
            return False
    if "num" in template["roles"] and not any(concepts[cid].get("count") for cid in pools["patient"]):
        return False
    return True


def _pick_template(templates: Sequence[Dict], pools: Dict[str, List[str]], need: Set[str], rng: random.Random) -> Dict:
    weights = []
    for template in templates:
        weight = template["weight"] + len(template["roles"])
        for role in template["roles"]:
            if any(cid in need for cid in pools[role]):
                weight += 3
        weights.append(weight)
    return rng.choices(list(templates), weights=weights, k=1)[0]


def _fill_roles(template: Dict, pools: Dict[str, List[str]], concepts: Dict[str, Dict],
                coverage: Counter, rng: random.Random) -> Optional[Dict[str, str]]:
    roles: Dict[str, str] = {}
    used: Set[str] = set()
    for role in template["roles"]:
        pool = [cid for cid in pools[role] if cid not in used]
        if role == "patient" and "num" in template["roles"]:
            pool = [cid for cid in pool if concepts[cid].get("count")]
        if not pool:
            return None
        pool.sort(key=lambda cid: (coverage.get(cid, 0), rng.random()))
        roles[role] = pool[0]
        used.add(pool[0])
    return roles


def _linearize(order: Sequence[str], roles: Dict[str, str]) -> List[str]:
    return [roles[role] for role in order if role in roles]


def _role_key(roles: Dict[str, str]) -> Tuple[Tuple[str, str], ...]:
    return tuple(sorted(roles.items()))


def _zh_sentence(roles: Dict[str, str], concepts: Dict[str, Dict], blank_role: Optional[str] = None) -> str:
    def word(role: str) -> str:
        if role not in roles:
            return ""
        if role == blank_role:
            return "＿＿"
        return concepts[roles[role]]["zh"]

    parts = [word("agent")]
    if "neg" in roles:
        parts.append(word("neg"))
    if "place" in roles:
        parts.append("在" + word("place"))
    parts.append(word("verb"))
    if "patient" in roles:
        if "num" in roles:
            parts.append(word("num"))
        parts.append(word("patient"))
    return "".join(parts)


def _en_noun_phrase(roles: Dict[str, str], concepts: Dict[str, Dict], blank_role: Optional[str]) -> str:
    patient = concepts[roles["patient"]]
    num_id = roles.get("num")
    if blank_role == "patient":
        head = "____"
    elif patient.get("count"):
        head = f"a {patient['en']}"
    else:
        head = patient["en"]
    if not num_id:
        return head
    word = "____" if blank_role == "num" else concepts[num_id]["en"]
    if blank_role == "patient":
        return f"{word} ____" + ("" if num_id == "one" else "s")
    if patient.get("count"):
        plural = patient.get("en_plural") or patient["en"] + "s"
        return f"{word} {patient['en'] if num_id == 'one' else plural}"
    return f"{word} {head}"


def _en_sentence(roles: Dict[str, str], concepts: Dict[str, Dict], blank_role: Optional[str] = None) -> str:
    agent = concepts[roles["agent"]]
    third = agent["cat"] == "person"
    if blank_role == "agent":
        subject = "____"
        third = False
    else:
        subject = agent.get("en_the") or agent["en"]
    verb = concepts[roles["verb"]]
    if blank_role == "verb":
        verb_word = "____" + ("s" if third and "neg" not in roles else "")
    elif "neg" in roles:
        verb_word = verb["en"]
    else:
        verb_word = verb.get("en_3") if third else verb["en"]
    neg = ""
    if "neg" in roles:
        neg = f" {'does' if third else 'do'} not"
    obj = ""
    if "patient" in roles:
        obj = " " + _en_noun_phrase(roles, concepts, blank_role)
    loc = ""
    if "place" in roles:
        place = concepts[roles["place"]]
        loc = " at " + ("____" if blank_role == "place" else place.get("en_the", "the " + place["en"]))
    return f"{subject}{neg} {verb_word}{obj}{loc}."


def _build_fragments(pack: Dict, pools: Dict[str, List[str]], concepts: Dict[str, Dict], order: Sequence[str],
                     target_base: int, bonus_count: int, rng: random.Random) -> List[Dict]:
    templates = [template for template in FRAME_TEMPLATES if _template_usable(template, pools, concepts)]
    if not templates:
        raise RuntimeError("tower_tongues: no usable frame template")
    role_of = {cid: role for role, pool in pools.items() for cid in pool}
    coverage: Counter = Counter()
    fragments: List[Dict] = []
    surfaces: Set[Tuple[str, ...]] = set()

    def add(roles: Dict[str, str], bonus: bool) -> bool:
        surface = tuple(_linearize(pack["order"], roles))
        if surface in surfaces:
            return False
        surfaces.add(surface)
        fragments.append({"roles": roles, "concepts": list(surface), "bonus": bonus})
        for cid in surface:
            coverage[cid] += 1
        return True

    def uncovered() -> Set[str]:
        return {cid for cid in order if coverage[cid] < _required_seen(concepts[cid]["cat"])}

    def fill(template: Dict, forced: Optional[str] = None) -> Optional[Dict[str, str]]:
        roles: Dict[str, str] = {}
        used: Set[str] = set()
        for role in template["roles"]:
            if forced and role_of.get(forced) == role and forced not in used:
                roles[role] = forced
                used.add(forced)
                continue
            pool = [cid for cid in pools[role] if cid not in used]
            if role == "patient" and "num" in template["roles"]:
                pool = [cid for cid in pool if concepts[cid].get("count")]
            if not pool:
                return None
            pool.sort(key=lambda cid: (coverage.get(cid, 0), rng.random()))
            roles[role] = pool[0]
            used.add(pool[0])
        return roles

    guard = 0
    while len(fragments) < target_base or uncovered():
        guard += 1
        if guard > 500 or len(fragments) > target_base + 6:
            raise RuntimeError("tower_tongues: fragment generation did not converge")
        need = uncovered()
        # Iterate `order`, never the set: set order varies with PYTHONHASHSEED and
        # the random tie-break below must consume the generator in a stable order.
        forced = min((cid for cid in order if cid in need),
                     key=lambda cid: (coverage[cid], rng.random())) if need else None
        candidates = [template for template in templates
                      if forced is None or role_of[forced] in template["roles"]]
        template = _pick_template(candidates, pools, need, rng)
        roles = fill(template, forced)
        if roles is None or not add(roles, False):
            continue
    added = 0
    while added < bonus_count and guard < 600:
        guard += 1
        template = _pick_template(templates, pools, set(), rng)
        roles = fill(template)
        if roles is not None and add(roles, True):
            added += 1
    return fragments


def _apply_glosses(fragments: Sequence[Dict], truth: Dict[str, str], targets: Sequence[str], rng: random.Random) -> None:
    already = {gid for fragment in fragments for index, gid in enumerate(fragment["glyphs"]) if str(index) in fragment["given"]}
    for gid in targets:
        if gid in already:
            continue
        spots = [(fragment, index) for fragment in fragments if not fragment["bonus"]
                 for index, token in enumerate(fragment["glyphs"]) if token == gid]
        if not spots:
            continue
        fragment, index = rng.choice(spots)
        fragment["given"][str(index)] = truth[gid]
        already.add(gid)


# -------------------------------------------------------------------- solver


def solve_domains(glyphs: Dict[str, Dict], bank: Dict[str, Dict], fragments: Sequence[Dict],
                  pack: Dict, fixed: Optional[Dict[str, str]] = None) -> Dict[str, Set[str]]:
    """Propagate every clue a player can see and return the surviving meanings.

    The clues are the ones the UI exposes: word-class affixes, shared roots,
    stroke counts, the position of function words and the given glosses.
    """
    rules = pack.get("rules", {})
    subjects = set(pack.get("subject_functions", ()))
    negators = set(pack.get("negators", ()))
    domains: Dict[str, Set[str]] = {}
    for gid, info in glyphs.items():
        cat = info["cat"]
        if cat == "num":
            domains[gid] = {cid for cid, concept in bank.items()
                            if concept["cat"] == "num" and concept.get("strokes") == info.get("strokes")
                            and bool(concept.get("ring")) == bool(info.get("ring"))}
        else:
            domains[gid] = {cid for cid, concept in bank.items() if concept["cat"] == cat}
    for fragment in fragments:
        tokens = fragment["glyphs"]
        for index, gid in enumerate(tokens):
            if glyphs[gid]["cat"] != "func":
                continue
            if rules.get("subject_first") and index == 0:
                domains[gid] &= subjects
            elif (rules.get("negator") == "before_verb" and index + 1 < len(tokens)
                  and glyphs[tokens[index + 1]]["cat"] == "verb"):
                domains[gid] &= negators
        for index, cid in fragment.get("given", {}).items():
            domains[tokens[int(index)]] &= {cid}
    for gid, cid in (fixed or {}).items():
        if gid in domains:
            domains[gid] &= {cid}
    return _propagate(domains, glyphs, bank)


def _propagate(domains: Dict[str, Set[str]], glyphs: Dict[str, Dict], bank: Dict[str, Dict]) -> Dict[str, Set[str]]:
    families: Dict[object, List[str]] = {}
    for gid, info in glyphs.items():
        if info["cat"] in ("func", "num"):
            continue
        families.setdefault(info["shape"], []).append(gid)
    changed = True
    while changed:
        changed = False
        family_clusters: Dict[object, Set[str]] = {}
        for shape, gids in families.items():
            clusters: Optional[Set[str]] = None
            for gid in gids:
                current = {bank[cid]["cluster"] for cid in domains[gid]}
                clusters = current if clusters is None else (clusters & current)
            clusters = clusters or set()
            family_clusters[shape] = clusters
            for gid in gids:
                narrowed = {cid for cid in domains[gid] if bank[cid]["cluster"] in clusters}
                if narrowed != domains[gid]:
                    domains[gid] = narrowed
                    changed = True
        for shape, clusters in family_clusters.items():
            if len(clusters) != 1:
                continue
            cluster = next(iter(clusters))
            for other, other_clusters in family_clusters.items():
                if other == shape or cluster not in other_clusters:
                    continue
                for gid in families[other]:
                    narrowed = {cid for cid in domains[gid] if bank[cid]["cluster"] != cluster}
                    if narrowed != domains[gid]:
                        domains[gid] = narrowed
                        changed = True
        singles: Dict[str, List[str]] = {}
        for gid, candidates in domains.items():
            if len(candidates) == 1:
                singles.setdefault(next(iter(candidates)), []).append(gid)
        for cid, owners in singles.items():
            if len(owners) != 1:
                continue
            for gid, candidates in domains.items():
                if gid != owners[0] and cid in candidates:
                    candidates.remove(cid)
                    changed = True
    return domains


# -------------------------------------------------------------------- puzzle


def _perturbations(roles: Dict[str, str], pools: Dict[str, List[str]], concepts: Dict[str, Dict]) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for role, pool in pools.items():
        if role not in roles:
            continue
        for alternative in pool:
            if alternative == roles[role]:
                continue
            if role == "patient" and "num" in roles and not concepts[alternative].get("count"):
                continue
            variant = dict(roles)
            variant[role] = alternative
            out.append(variant)
    if "neg" in roles:
        variant = dict(roles)
        del variant["neg"]
        out.append(variant)
    elif pools["neg"]:
        variant = dict(roles)
        variant["neg"] = pools["neg"][0]
        out.append(variant)
    return out


def _build_gates(pack: Dict, pools: Dict[str, List[str]], concepts: Dict[str, Dict], truth: Dict[str, str],
                 concept_glyph: Dict[str, str], glyphs: Dict[str, Dict], glossed: Set[str],
                 rng: random.Random) -> List[Dict]:
    templates = [template for template in FRAME_TEMPLATES if _template_usable(template, pools, concepts)]
    rich = [template for template in templates if len(template["roles"]) >= 4] or templates
    with_patient = [template for template in rich if "patient" in template["roles"]] or rich
    empty: Counter = Counter()
    thresholds = [math.ceil(ratio * len(truth)) for ratio in GATE_RATIOS]
    gates: List[Dict] = []

    roles = _fill_roles(rng.choice(with_patient), pools, concepts, empty, rng)
    options = [roles]
    variants = _perturbations(roles, pools, concepts)
    rng.shuffle(variants)
    seen_text = {_zh_sentence(roles, concepts)}
    seen_key = {_role_key(roles)}
    for variant in variants:
        key = _role_key(variant)
        text = _zh_sentence(variant, concepts)
        if key in seen_key or text in seen_text:
            continue
        seen_key.add(key)
        seen_text.add(text)
        options.append(variant)
        if len(options) == 4:
            break
    rng.shuffle(options)
    tokens = [concept_glyph[cid] for cid in _linearize(pack["order"], roles)]
    gates.append({
        "id": "g1", "kind": "choose", "order": 0, "threshold": thresholds[0], "after": [],
        "glyphs": tokens, "required": list(tokens),
        "options": [{"zh": _zh_sentence(option, concepts), "en": _en_sentence(option, concepts)} for option in options],
        "answer": next(index for index, option in enumerate(options) if _role_key(option) == _role_key(roles)),
    })

    roles = _fill_roles(rng.choice(with_patient), pools, concepts, empty, rng)
    tokens = [concept_glyph[cid] for cid in _linearize(pack["order"], roles)]
    blank_pool = [role for role in roles
                  if concept_glyph[roles[role]] not in glossed and concepts[roles[role]]["cat"] != "num"]
    if not blank_pool:
        blank_pool = [role for role in roles if concept_glyph[roles[role]] not in glossed] or list(roles)
    blank_role = rng.choice(blank_pool)
    answer_gid = concept_glyph[roles[blank_role]]
    gates.append({
        "id": "g2", "kind": "fill", "order": 1, "threshold": thresholds[1], "after": ["g1"],
        "glyphs": tokens, "required": [gid for gid in tokens if gid != answer_gid],
        "prompt": {"zh": _zh_sentence(roles, concepts, blank_role), "en": _en_sentence(roles, concepts, blank_role)},
        "answer_gid": answer_gid,
    })

    roles = _fill_roles(rng.choice(rich), pools, concepts, empty, rng)
    tokens = [concept_glyph[cid] for cid in _linearize(pack["order"], roles)]
    extras = [gid for gid in truth if gid not in tokens]
    rng.shuffle(extras)
    tiles = list(tokens) + extras[:3]
    rng.shuffle(tiles)
    gates.append({
        "id": "g3", "kind": "reply", "order": 2, "threshold": thresholds[2], "after": ["g2"],
        "glyphs": tokens, "required": list(tokens),
        "prompt": {"zh": _zh_sentence(roles, concepts), "en": _en_sentence(roles, concepts)},
        "tiles": tiles, "answer": tokens,
    })
    return gates


def build_puzzle(pack_id: str, length: int, difficulty: str, seed: int) -> Dict:
    """Generate a full puzzle and guarantee it is solvable by propagation alone."""
    pack = PACKS[pack_id]
    rng = random.Random(seed)
    in_play, order = _in_play(pack, length)
    bank = _build_bank(pack, length, difficulty, rng)
    glyphs, truth = _assign_glyphs(order, in_play, rng)
    concept_glyph = {cid: gid for gid, cid in truth.items()}
    pools = _role_pools(pack, in_play, order)
    fragments = _build_fragments(pack, pools, in_play, order,
                                 BASE_FRAGMENTS[length], BONUS_FRAGMENTS[length], rng)
    titles = list(pack["titles"])
    rng.shuffle(titles)
    bonus_titles = list(pack["bonus_titles"])
    bonus_index = 0
    for index, fragment in enumerate(fragments):
        fragment["id"] = f"f{index + 1}"
        fragment["glyphs"] = [concept_glyph[cid] for cid in fragment["concepts"]]
        fragment["given"] = {}
        if fragment["bonus"]:
            fragment["title"] = bonus_titles[bonus_index % len(bonus_titles)]
            fragment["unlock_gate"] = "g1" if bonus_index == 0 else "g2"
            bonus_index += 1
        else:
            fragment["title"] = titles[index % len(titles)]
            fragment["unlock_gate"] = None

    candidates = [gid for gid, info in glyphs.items() if info["cat"] != "num"]
    rng.shuffle(candidates)
    glossed: Set[str] = set(candidates[:max(1, round(GLOSS_RATIO[difficulty] * len(truth)))])
    _apply_glosses(fragments, truth, sorted(glossed), rng)
    base = [fragment for fragment in fragments if not fragment["bonus"]]
    for _ in range(len(truth) + 4):
        domains = solve_domains(glyphs, bank, base, pack)
        ambiguous = sorted((gid for gid, candidates in domains.items() if len(candidates) != 1),
                           key=lambda gid: (len(domains[gid]), gid))
        if not ambiguous:
            break
        glossed.add(ambiguous[0])
        _apply_glosses(fragments, truth, [ambiguous[0]], rng)
    else:
        raise RuntimeError("tower_tongues: solver could not close the puzzle")
    for gid, cid in truth.items():
        if domains[gid] != {cid}:
            raise RuntimeError(f"tower_tongues: solver disagrees on {gid}")

    gates = _build_gates(pack, pools, in_play, truth, concept_glyph, glyphs, glossed, rng)
    glyph_order = list(truth)
    pages = [glyph_order[index:index + 4] for index in range(0, len(glyph_order), 4)]
    return {"glyphs": glyphs, "truth": truth, "bank": bank, "fragments": fragments, "gates": gates, "pages": pages}


# --------------------------------------------------------------------- state


def _known_map(state: Dict, player_id: str) -> Dict[str, str]:
    known: Dict[str, str] = {}
    if state["config"].get("share_verified"):
        for member in state["players"].values():
            known.update(member["verified"])
            known.update(member["revealed"])
        return known
    player = state["players"].get(player_id)
    if player:
        known.update(player["verified"])
        known.update(player["revealed"])
    return known


def _given_map(state: Dict) -> Dict[str, str]:
    given: Dict[str, str] = {}
    for fragment in state["fragments"]:
        for index, cid in fragment["given"].items():
            given[fragment["glyphs"][int(index)]] = cid
    return given


def _fragment_unlocked(state: Dict, fragment: Dict) -> bool:
    gate = fragment.get("unlock_gate")
    if not gate:
        return True
    return any(member["gate_solved"].get(gate) for member in state["players"].values())


def _refresh_seen(state: Dict, player: Dict) -> None:
    read = set(player["read"])
    seen: Counter = Counter()
    for fragment in state["fragments"]:
        if fragment["id"] in read:
            for gid in set(fragment["glyphs"]):
                seen[gid] += 1
    player["seen"] = dict(seen)


def _gate_status(state: Dict, player_id: str, gate: Dict) -> Dict:
    player = state["players"][player_id]
    known = _known_map(state, player_id)
    missing = [gid for gid in gate["required"] if gid not in known]
    order_ok = all(player["gate_solved"].get(previous) for previous in gate["after"])
    unlocked = not missing and len(known) >= gate["threshold"] and order_ok
    return {"unlocked": unlocked, "solved": bool(player["gate_solved"].get(gate["id"])),
            "missing": missing, "order_ok": order_ok}


def _page_ready(state: Dict, player: Dict, page_glyphs: Sequence[str]) -> bool:
    for gid in page_glyphs:
        if player["seen"].get(gid, 0) < _required_seen(state["glyphs"][gid]["cat"]):
            return False
    return True


def _page_locked(player: Dict, page_state: Dict) -> bool:
    lock = page_state["lock"]
    if lock is None:
        return False
    return not (player["read_events"] > lock["events"] and player["last_read"] != lock["last"])


def _fragments_with(state: Dict, gid: str) -> List[str]:
    return [fragment["id"] for fragment in state["fragments"]
            if gid in fragment["glyphs"] and _fragment_unlocked(state, fragment)]


def _log(state: Dict, kind: str, player_id: str, **extra: object) -> None:
    entry = {"step": state["step"], "kind": kind, "player_id": player_id,
             "name": state["players"][player_id]["name"]}
    entry.update(extra)
    state["log"].append(entry)
    del state["log"][:-MAX_LOG]


def _build_hint(state: Dict, player_id: str, level: int) -> Dict:
    player = state["players"][player_id]
    known = _known_map(state, player_id)
    truth = state["truth"]
    unknown = [gid for gid in truth if gid not in known]
    step = state["step"]
    if not unknown:
        return {"level": level, "kind": "complete", "glyphs": [], "fragments": [], "concept": None, "step": step,
                "zh": "所有字都已确认。接下来去读翻译关。",
                "en": "Every glyph is confirmed. Move on to the translation gates."}
    pack = PACKS[state["pack"]]
    base = [fragment for fragment in state["fragments"] if not fragment["bonus"]]
    fixed = dict(_given_map(state))
    fixed.update(known)
    domains = solve_domains(state["glyphs"], state["bank"], base, pack, fixed)

    if level == 1:
        families: Dict[object, List[str]] = {}
        for gid in unknown:
            info = state["glyphs"][gid]
            if info["cat"] in ("func", "num"):
                continue
            families.setdefault(info["shape"], []).append(gid)
        if families:
            members = max(families.values(), key=len)
            names = "、".join(members)
            return {"level": 1, "kind": "family", "glyphs": members, "fragments": _fragments_with(state, members[0])[:2],
                    "concept": None, "step": step,
                    "zh": f"字 {names} 形状同源，属于同一个词族。先在词库里找出哪一组词能同时对上它们的词类标记。",
                    "en": f"Glyphs {', '.join(members)} share a root, so they belong to one word family. "
                          "Find the bank group whose word-class marks fit all of them."}
        return {"level": 1, "kind": "grammar", "glyphs": [gid for gid in unknown if state["glyphs"][gid]["cat"] == "func"][:3],
                "fragments": [], "concept": None, "step": step,
                "zh": "句首的虚词是主语（我或你），紧挨在动词前面的虚词是「不」。数词看竖画的数量。",
                "en": "A function word at the start is the subject (I or you); one right before a verb is \"not\". "
                      "Numerals show their value as strokes."}

    ranked = sorted(unknown, key=lambda gid: (len(domains[gid]), gid))
    if level == 2:
        gid = ranked[0]
        cat = state["glyphs"][gid]["cat"]
        fragments = _fragments_with(state, gid)[:2]
        cat_zh = CATEGORY_LABEL[cat]["zh"]
        cat_en = CATEGORY_LABEL[cat]["en"]
        if len(domains[gid]) == 1:
            zh = f"字 {gid} 现在就能推出：它带「{cat_zh}」标记，只有一个{cat_zh}能对上。对照残卷 {'、'.join(fragments)}。"
            en = (f"Glyph {gid} can be deduced now: it carries the {cat_en} mark and only one {cat_en} fits. "
                  f"Compare fragments {', '.join(fragments)}.")
        else:
            zh = f"字 {gid} 带「{cat_zh}」标记。对照残卷 {'、'.join(fragments)} 里它前后的注疏，缩小范围。"
            en = (f"Glyph {gid} carries the {cat_en} mark. Compare the glosses around it in fragments "
                  f"{', '.join(fragments)} to narrow it down.")
        return {"level": 2, "kind": "focus", "glyphs": [gid], "fragments": fragments, "concept": None, "step": step,
                "zh": zh, "en": en}

    gid = max(unknown, key=lambda candidate: (len(domains[candidate]), candidate))
    cid = truth[gid]
    concept = state["bank"][cid]
    player["revealed"][gid] = cid
    return {"level": 3, "kind": "reveal", "glyphs": [gid], "fragments": _fragments_with(state, gid)[:2], "concept": cid,
            "step": step,
            "zh": f"字 {gid} 的意思是「{concept['zh']}」。",
            "en": f"Glyph {gid} means \"{concept['en']}\"."}


def _new_player(meta: Dict) -> Dict:
    return {
        "name": meta.get("name", meta["player_id"]),
        "seat": meta.get("seat", 0),
        "read": [],
        "read_events": 0,
        "last_read": None,
        "seen": {},
        "pages": [],
        "guess": {},
        "memo": {},
        "verified": {},
        "revealed": {},
        "fails": 0,
        "hints": 0,
        "hint": None,
        "gate_attempts": {},
        "gate_solved": {},
        "score": 0,
        "feedback": None,
        "gate_feedback": None,
    }


class TowerTonguesGame:
    game_id = GAME_ID
    min_players = 1
    max_players = MAX_PLAYERS
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        active_game_guard="unfinished",
        restore_for_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Tower Tongues needs a valid configuration")
        player_ids = [player["player_id"] for player in players]
        if not 1 <= len(players) <= MAX_PLAYERS or len(set(player_ids)) != len(players):
            raise ValueError("Tower Tongues needs 1 to 4 distinct players")
        pack_id = config.get("pack", "potters")
        length = int(config.get("length", 16))
        difficulty = config.get("difficulty", "standard")
        share = bool(config.get("share_verified", False))
        seed = _normalize_seed(config.get("seed"))
        puzzle = build_puzzle(pack_id, length, difficulty, seed)
        state = {
            "game_id": GAME_ID,
            "config": {"pack": pack_id, "length": length, "difficulty": difficulty, "share_verified": share},
            "seed": seed,
            "pack": pack_id,
            "step": 0,
            "stage": "explore",
            "game_over": False,
            "ready": [],
            "finish": None,
            "glyphs": puzzle["glyphs"],
            "truth": puzzle["truth"],
            "bank": puzzle["bank"],
            "fragments": puzzle["fragments"],
            "gates": puzzle["gates"],
            "pages": puzzle["pages"],
            "players": {},
            "player_meta": copy.deepcopy(players),
            "log": [],
        }
        for meta in players:
            player = _new_player(meta)
            player["pages"] = [{"solved": False, "lock": None} for _ in puzzle["pages"]]
            player["read"] = [puzzle["fragments"][0]["id"]]
            player["read_events"] = 1
            player["last_read"] = puzzle["fragments"][0]["id"]
            state["players"][meta["player_id"]] = player
            _refresh_seen(state, player)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["stage"] == "finished":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return ["read_fragment", "note", "verify_page", "answer_gate", "hint"]

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if player_id not in state["players"]:
            return [], "You are not seated in this room"
        if state["game_over"]:
            return [], "The game is already over"
        kind = action["type"]
        if state["stage"] == "finished" and kind != "confirm_end":
            return [], "The floor is complete. Confirm the results to continue."
        if kind == "confirm_end":
            if state["stage"] != "finished":
                return [], "The game is not finished yet"
            if player_id not in state["ready"]:
                state["ready"].append(player_id)
            state["step"] += 1
            _log(state, "confirm", player_id)
            if len(state["ready"]) == len(state["players"]):
                state["game_over"] = True
            return [{"type": "tower_tongues", "kind": "confirm_end", "player": state["players"][player_id]["name"]}], None

        player = state["players"][player_id]
        if kind == "read_fragment":
            error = _do_read(state, player_id, player, action.get("fragment"))
        elif kind == "note":
            error = _do_note(state, player_id, player, action)
        elif kind == "verify_page":
            error = _do_verify(state, player_id, player, action)
        elif kind == "answer_gate":
            error = _do_gate(state, player_id, player, action)
        elif kind == "hint":
            error = _do_hint(state, player_id, player, action)
        else:
            error = "Unknown action"
        if error:
            return [], error
        state["step"] += 1
        return [{"type": "tower_tongues", "kind": kind, "player": player["name"]}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        pack = PACKS[state["pack"]]
        seated = state["players"].get(viewer_id)
        player = seated or _new_player({"player_id": viewer_id})
        known = _known_map(state, viewer_id) if seated else {}
        given = _given_map(state)
        bank = state["bank"]
        read = set(player["read"])

        fragments = []
        for fragment in state["fragments"]:
            tokens = []
            complete = True
            for gid in fragment["glyphs"]:
                # A gloss given anywhere annotates every occurrence of that glyph, so the
                # same glyph never shows a meaning in one fragment and a question mark in another.
                cid = known.get(gid) or given.get(gid)
                if cid is None:
                    complete = False
                tokens.append({"gid": gid, "gloss": cid, "given": gid in given and gid not in known})
            sentence = None
            if complete:
                sentence = {"zh": _zh_sentence(fragment["roles"], bank), "en": _en_sentence(fragment["roles"], bank)}
            fragments.append({
                "id": fragment["id"], "title": fragment["title"], "bonus": fragment["bonus"],
                "unlocked": _fragment_unlocked(state, fragment), "read": fragment["id"] in read,
                "tokens": tokens, "sentence": sentence,
            })

        pages = []
        for index, page_glyphs in enumerate(state["pages"]):
            page_state = player["pages"][index] if index < len(player["pages"]) else {"solved": False, "lock": None}
            entries = []
            for gid in page_glyphs:
                info = state["glyphs"][gid]
                entries.append({
                    "gid": gid, "cat": info["cat"],
                    "seen": player["seen"].get(gid, 0), "required": _required_seen(info["cat"]),
                    "known": known.get(gid), "given": given.get(gid),
                    "guess": player["guess"].get(gid), "memo": player["memo"].get(gid, ""),
                })
            pages.append({
                "id": index, "solved": page_state["solved"], "locked": _page_locked(player, page_state),
                "ready": _page_ready(state, player, page_glyphs), "glyphs": entries,
            })

        gates = []
        for gate in state["gates"]:
            status = _gate_status(state, viewer_id, gate) if seated else {
                "unlocked": False, "solved": False, "missing": list(gate["required"]), "order_ok": False}
            entry = {
                "id": gate["id"], "kind": gate["kind"], "order": gate["order"], "threshold": gate["threshold"],
                "unlocked": status["unlocked"], "solved": status["solved"], "missing": status["missing"],
                "order_ok": status["order_ok"], "attempts": player["gate_attempts"].get(gate["id"], 0),
                "glyphs": list(gate["glyphs"]),
            }
            if gate["kind"] == "choose":
                entry["options"] = [dict(option) for option in gate["options"]]
                entry["answer"] = gate["answer"] if status["solved"] else None
            elif gate["kind"] == "fill":
                entry["prompt"] = dict(gate["prompt"])
                entry["answer_gid"] = gate["answer_gid"] if status["solved"] else None
            else:
                entry["prompt"] = dict(gate["prompt"])
                entry["tiles"] = list(gate["tiles"])
                entry["answer"] = list(gate["answer"]) if status["solved"] else None
            gates.append(entry)

        used = set(known.values()) | set(given.values())
        bank_view = [
            {"id": cid, "cat": concept["cat"], "zh": concept["zh"], "en": concept["en"],
             "icon": concept.get("icon", ""), "used": cid in used}
            for cid, concept in sorted(bank.items(),
                                       key=lambda item: (CATEGORY_ORDER.index(item[1]["cat"]), item[1]["zh"]))
        ]

        players = []
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            member = state["players"][pid]
            players.append({
                "player_id": pid, "name": member["name"], "seat": member["seat"],
                "verified": len(member["verified"]), "revealed": len(member["revealed"]),
                "score": member["score"], "fails": member["fails"], "hints": member["hints"],
                "gates_solved": sum(1 for gate in state["gates"] if member["gate_solved"].get(gate["id"])),
                "ready": pid in state["ready"],
            })

        summary = None
        if state["stage"] != "explore":
            summary = []
            for meta in state["player_meta"]:
                pid = meta["player_id"]
                member = state["players"][pid]
                summary.append({
                    "player_id": pid, "name": member["name"], "score": member["score"],
                    "verified": len(member["verified"]), "revealed": len(member["revealed"]),
                    "fails": member["fails"], "hints": member["hints"],
                    "gates": [{"id": gate["id"], "solved": bool(member["gate_solved"].get(gate["id"])),
                               "attempts": member["gate_attempts"].get(gate["id"], 0)} for gate in state["gates"]],
                })

        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "step": state["step"],
            "stage": state["stage"],
            "game_over": state["game_over"],
            "ready": list(state["ready"]),
            "finish": copy.deepcopy(state["finish"]),
            "config": dict(state["config"]),
            "mode": "solo" if len(state["players"]) == 1 else "coop",
            "pack": {"id": pack["id"], "name": pack["name"], "order": pack["order"], "order_note": pack["order_note"]},
            "glyphs": {gid: {**info, "known": known.get(gid)} for gid, info in state["glyphs"].items()},
            "shapes": SHAPES,
            "categories": CATEGORY_LABEL,
            "bank": bank_view,
            "fragments": fragments,
            "pages": pages,
            "gates": gates,
            "progress": {"known": len(known), "total": len(state["truth"]), "given": len(given)},
            "players": players,
            "legal_actions": TowerTonguesGame.get_legal_actions(state, viewer_id),
            "feedback": copy.deepcopy(player["feedback"]),
            "gate_feedback": copy.deepcopy(player["gate_feedback"]),
            "hint": copy.deepcopy(player["hint"]),
            "log": copy.deepcopy(state["log"]),
            "summary": summary,
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        """A simple apprentice: it reads everything, confirms pages and answers gates."""
        if bot_id not in state["players"] or state["game_over"]:
            return None
        player = state["players"][bot_id]
        if state["stage"] == "finished":
            return None if bot_id in state["ready"] else {"type": "confirm_end"}
        unlocked = [fragment for fragment in state["fragments"] if _fragment_unlocked(state, fragment)]
        unread = [fragment["id"] for fragment in unlocked if fragment["id"] not in player["read"]]
        if unread:
            return {"type": "read_fragment", "fragment": unread[0]}
        known = _known_map(state, bot_id)
        for index, page_glyphs in enumerate(state["pages"]):
            page_state = player["pages"][index]
            if page_state["solved"] or not _page_ready(state, player, page_glyphs):
                continue
            if _page_locked(player, page_state):
                other = next((item["id"] for item in unlocked if item["id"] != player["last_read"]),
                             unlocked[0]["id"])
                return {"type": "read_fragment", "fragment": other}
            mapping = {gid: state["truth"][gid] for gid in page_glyphs
                       if gid not in known and gid not in _given_map(state)}
            return {"type": "verify_page", "page": index, "mapping": mapping}
        for gate in state["gates"]:
            status = _gate_status(state, bot_id, gate)
            if not status["unlocked"] or status["solved"]:
                continue
            if gate["kind"] == "choose":
                return {"type": "answer_gate", "gate": gate["id"], "option": gate["answer"]}
            if gate["kind"] == "fill":
                return {"type": "answer_gate", "gate": gate["id"], "token": gate["answer_gid"]}
            return {"type": "answer_gate", "gate": gate["id"], "tokens": list(gate["answer"])}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


# ------------------------------------------------------------------ actions


def _do_read(state: Dict, player_id: str, player: Dict, fragment_id: object) -> Optional[str]:
    fragment = next((item for item in state["fragments"] if item["id"] == fragment_id), None)
    if fragment is None:
        return "Unknown fragment"
    if not _fragment_unlocked(state, fragment):
        return "This fragment is still locked"
    if fragment["id"] not in player["read"]:
        player["read"].append(fragment["id"])
        _refresh_seen(state, player)
        _log(state, "read", player_id, fragment=fragment["id"])
    player["read_events"] += 1
    player["last_read"] = fragment["id"]
    return None


def _do_note(state: Dict, player_id: str, player: Dict, action: Dict) -> Optional[str]:
    gid = action.get("glyph")
    if gid not in state["glyphs"]:
        return "Unknown glyph"
    if "memo" in action:
        memo = re.sub(r"[\x00-\x1f\x7f]", "", str(action["memo"]))[:MAX_MEMO]
        if memo:
            player["memo"][gid] = memo
        else:
            player["memo"].pop(gid, None)
    if "concept" in action:
        cid = action["concept"]
        if cid == "":
            player["guess"].pop(gid, None)
        else:
            if cid not in state["bank"]:
                return "Unknown word"
            if gid in _known_map(state, player_id) or gid in _given_map(state):
                return "This glyph is already confirmed"
            player["guess"][gid] = cid
    return None


def _do_verify(state: Dict, player_id: str, player: Dict, action: Dict) -> Optional[str]:
    index = action.get("page")
    if not isinstance(index, int) or not 0 <= index < len(state["pages"]):
        return "Unknown page"
    page_glyphs = state["pages"][index]
    page_state = player["pages"][index]
    if page_state["solved"]:
        return "This page is already confirmed"
    if _page_locked(player, page_state):
        return "Read a different fragment before verifying this page again"
    if not _page_ready(state, player, page_glyphs):
        return "Every glyph on a page must appear in enough fragments you have read"
    mapping = action.get("mapping") or {}
    if not isinstance(mapping, dict) or any(gid not in page_glyphs for gid in mapping):
        return "Invalid mapping"
    known = _known_map(state, player_id)
    given = _given_map(state)
    truth = state["truth"]
    correct = sum(1 for gid in page_glyphs
                  if gid in known or gid in given or mapping.get(gid) == truth[gid])
    total = len(page_glyphs)
    solved = correct == total
    if solved:
        newly = 0
        for gid in page_glyphs:
            if gid not in player["verified"] and gid not in player["revealed"]:
                player["verified"][gid] = truth[gid]
                newly += 1
        player["score"] += SCORE_VERIFY * newly
        page_state["solved"] = True
        page_state["lock"] = None
    else:
        player["fails"] += 1
        player["score"] = max(0, player["score"] + SCORE_FAIL)
        page_state["lock"] = {"events": player["read_events"], "last": player["last_read"]}
    player["feedback"] = {"page": index, "correct": correct, "total": total, "solved": solved,
                          "step": state["step"] + 1}
    _log(state, "verify_ok" if solved else "verify_fail", player_id, page=index, correct=correct, total=total)
    return None


def _do_gate(state: Dict, player_id: str, player: Dict, action: Dict) -> Optional[str]:
    gate = next((item for item in state["gates"] if item["id"] == action.get("gate")), None)
    if gate is None:
        return "Unknown gate"
    status = _gate_status(state, player_id, gate)
    if status["solved"]:
        return "You already solved this gate"
    if not status["unlocked"]:
        return "This gate is still locked"
    if gate["kind"] == "choose":
        correct = action.get("option") == gate["answer"]
    elif gate["kind"] == "fill":
        correct = action.get("token") == gate["answer_gid"]
    else:
        correct = list(action.get("tokens") or []) == gate["answer"]
    attempts = player["gate_attempts"].get(gate["id"], 0)
    if correct:
        player["gate_solved"][gate["id"]] = True
        player["score"] += SCORE_GATE_FIRST if attempts == 0 else SCORE_GATE_RETRY
        if gate["order"] == len(state["gates"]) - 1:
            player["score"] += SCORE_FINISH
            if state["stage"] == "explore":
                state["stage"] = "finished"
                state["finish"] = {"solved_by": player_id, "step": state["step"] + 1}
    else:
        player["gate_attempts"][gate["id"]] = attempts + 1
        player["score"] = max(0, player["score"] + SCORE_FAIL)
    player["gate_feedback"] = {"gate": gate["id"], "correct": correct, "step": state["step"] + 1}
    _log(state, "gate_ok" if correct else "gate_fail", player_id, gate=gate["id"])
    return None


def _do_hint(state: Dict, player_id: str, player: Dict, action: Dict) -> Optional[str]:
    level = action.get("level")
    if level not in HINT_COST:
        return "Choose a hint level between 1 and 3"
    hint = _build_hint(state, player_id, level)
    player["hint"] = hint
    player["hints"] += 1
    player["score"] = max(0, player["score"] - HINT_COST[level])
    _log(state, "hint", player_id, level=level)
    return None


__all__ = [
    "ACTION_SCHEMA", "BASE_FRAGMENTS", "CATEGORY_LABEL", "CONFIG_SCHEMA", "DIFFICULTIES", "GAME_ID",
    "HINT_COST", "LENGTHS", "PACKS", "SCORE_FINISH", "SCORE_GATE_FIRST", "SCORE_VERIFY", "SHAPES",
    "TowerTonguesGame", "build_puzzle", "solve_domains",
]
