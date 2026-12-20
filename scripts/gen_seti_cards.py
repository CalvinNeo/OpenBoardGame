#!/usr/bin/env python3
"""Generate game/assets/seti/cards.json for SETI.

The deck follows the structure of the physical SETI deck: every card has a
cost and a main effect, a free-action corner (discard for a small benefit),
two sector symbols for the Scan action, an income type for tucking, and
optionally a mission or an end-game scoring box. The individual cards are an
original reconstruction with real mission and instrument names, not a
transcription of the printed deck (see designs/task239.md).

Run from the repository root:
    python3 scripts/gen_seti_cards.py
"""
import json
from pathlib import Path


OUT = Path(__file__).resolve().parents[1] / "game/assets/seti/cards.json"

RES = {
    "credits": ("credit", "信用点", "💰"),
    "energy": ("energy", "能量", "⚡"),
    "publicity": ("publicity", "声望", "📣"),
    "data": ("data", "数据", "📊"),
    "score": ("point", "分", "🏆"),
    "cards": ("card", "张牌", "🃏"),
    "moves": ("movement point", "点移动力", "🛸"),
}
WHAT = {
    "orbiters": ("orbiter", "轨道器"),
    "landers": ("lander", "着陆器"),
    "figures_on_board": ("orbiter or lander", "轨道器或着陆器"),
    "techs": ("technology", "科技"),
    "tech_types": ("technology type", "科技类型"),
    "sector_wins": ("sector win", "扇区胜利"),
    "traces": ("life trace", "生命痕迹"),
    "income_cards": ("tucked income card", "收入牌"),
    "missions": ("completed mission", "已完成任务"),
    "species_cards": ("species card", "物种牌"),
    "probes_in_space": ("probe in space", "太空中的探测器"),
}
ON = {
    "signal": ("mark a signal", "标记一个信号"),
    "orbit": ("put a probe into orbit", "让探测器进入轨道"),
    "land": ("land a probe", "让探测器着陆"),
    "launch": ("launch a probe", "发射一个探测器"),
    "tech": ("research a technology", "研究一项科技"),
    "tuck": ("tuck a card for income", "把一张牌 tuck 成收入"),
    "data_placed": ("place data in your computer", "把数据放进计算机"),
    "sector_win": ("win a sector", "赢得一个扇区"),
    "trace": ("mark a life trace", "标记一个生命痕迹"),
}
TECH_TYPE = {
    "probe": ("probe", "探测器"),
    "telescope": ("telescope", "望远镜"),
    "computer": ("computer", "计算机"),
}
TRACE = {
    "signal": ("signal", "信号"),
    "planet": ("planet", "行星"),
    "data": ("data", "数据"),
    "any": ("any", "任意"),
}


def g(res, n=1):
    return {"op": "gain", "res": res, "n": n}


def sig(n=1, where="any"):
    return {"op": "signal", "n": n, "where": where}


def launch(force=False):
    return {"op": "launch", "force": force}


def tuck(n=1):
    return {"op": "tuck", "n": n}


def research(kind):
    return {"op": "research", "type": kind}


def place(n=1):
    return {"op": "place", "n": n}


def row():
    return {"op": "row"}


def per(what, n=1):
    return {"op": "per", "what": what, "n": n}


def trace(kind="any"):
    return {"op": "trace", "type": kind}


def m_cond(what, minimum, reward):
    return {"type": "conditional", "what": what, "min": minimum, "reward": reward}


def m_trig(on, reward, times=3):
    return {"type": "trigger", "on": on, "reward": reward, "times": times}


def plural(word, n):
    if n == 1 or word in ("energy", "data", "publicity"):
        return word
    if word.endswith("y") and word[-2:] not in ("ay", "ey", "oy", "uy"):
        return word[:-1] + "ies"
    if word.endswith(("s", "x", "ch", "sh")):
        return word + "es"
    return word + "s"


def res_text(res, n, lang):
    en, zh, emoji = RES[res]
    if lang == "zh":
        return f"{n} {zh}{emoji}"
    return f"{n} {plural(en, n)} {emoji}"


def op_text(op, lang):
    kind = op["op"]
    if kind == "gain":
        return ("Gain " if lang == "en" else "获得 ") + res_text(op["res"], op["n"], lang)
    if kind == "signal":
        n = op["n"]
        where = op.get("where", "any")
        if lang == "zh":
            where_zh = "任意扇区" if where == "any" else "地球所在扇区"
            return f"在{where_zh}标记 {n} 个信号 📡"
        where_en = "any sector" if where == "any" else "Earth's sector"
        return f"Mark {n} {plural('signal', n)} in {where_en} 📡"
    if kind == "launch":
        return "Launch 1 probe for free 🚀" if lang == "en" else "免费发射 1 个探测器 🚀"
    if kind == "tuck":
        n = op["n"]
        if lang == "zh":
            return f"将 {n} 张手牌 tuck 成收入"
        return f"Tuck {n} {plural('card', n)} from your hand for income"
    if kind == "research":
        en, zh = TECH_TYPE[op["type"]]
        if lang == "zh":
            return f"免费研究 1 项{zh}科技 🔬"
        return f"Research 1 {en} technology for free 🔬"
    if kind == "place":
        n = op["n"]
        if lang == "zh":
            return f"把最多 {n} 个数据放进计算机 💻"
        return f"Place up to {n} data into your computer 💻"
    if kind == "row":
        return "Take 1 card from the card row 🃏" if lang == "en" else "从牌列拿 1 张牌 🃏"
    if kind == "per":
        en, zh = WHAT[op["what"]]
        if lang == "zh":
            return f"每有 1 个{zh}，得 {op['n']} 分"
        return f"Score {op['n']} per {en}"
    if kind == "trace":
        en, zh = TRACE[op["type"]]
        if lang == "zh":
            return f"获得 1 个{zh}生命痕迹 🧬"
        return f"Gain 1 {en} life trace 🧬"
    raise ValueError(f"unknown op {kind}")


def join_ops(ops, lang):
    parts = [op_text(op, lang) for op in ops]
    if lang == "zh":
        return "，".join(parts)
    if len(parts) == 1:
        return parts[0]
    rest = [part[0].lower() + part[1:] for part in parts[1:]]
    return ", ".join([parts[0]] + rest[:-1]) + " and " + rest[-1]


def mission_text(mission, lang):
    if not mission:
        return ""
    if mission["type"] == "conditional":
        en, zh = WHAT[mission["what"]]
        reward = join_ops(mission["reward"], lang)
        if lang == "zh":
            return f"任务：当你至少拥有 {mission['min']} 个{zh}时，可以完成：{reward}"
        return f"Mission: once you have at least {mission['min']} {plural(en, mission['min'])}, you may complete it: {reward}"
    en, zh = ON[mission["on"]]
    reward = join_ops(mission["reward"], lang)
    times = mission["times"]
    if lang == "zh":
        return f"任务：每当你{zh}，{reward}（最多 {times} 次）"
    return f"Mission: each time you {en}, {reward[0].lower() + reward[1:]} (up to {times} times)"


def endgame_text(endgame, lang):
    if not endgame:
        return ""
    en, zh = WHAT[endgame["what"]]
    points = endgame["points"]
    cap = endgame.get("cap")
    if lang == "zh":
        base = f"终局：每有 1 个{zh}得 {points} 分"
        return base + (f"（最多计 {cap} 个）" if cap else "")
    base = f"End game: {points} {plural('point', points)} per {en}"
    return base + (f" (up to {cap})" if cap else "")


def cost_text(cost, lang):
    if not cost:
        return ""
    parts = []
    for res in ("credits", "energy", "publicity"):
        if cost.get(res):
            parts.append(res_text(res, cost[res], lang))
    return ("Pay " if lang == "en" else "花费 ") + " + ".join(parts)


def free_text(free, lang):
    if not free:
        return ""
    res, n = free
    if lang == "zh":
        return "自由行动（弃掉此牌）：" + op_text(g(res, n), "zh")
    return "Free action (discard): " + op_text(g(res, n), "en")


def build(card_id, en, zh, cost, effect, free, income, mission=None, endgame=None, species=None, index=0):
    income = {"card": "cards"}.get(income, income)
    sectors = sorted({(index * 3) % 8, (index * 3 + 3 + (index % 3)) % 8})
    if len(sectors) < 2:
        sectors = sorted({(index * 3) % 8, ((index * 3) % 8 + 1) % 8})
    card = {
        "id": card_id,
        "name": {"en": en, "zh": zh},
        "cost": cost or {},
        "effect": effect,
        "free": {"res": free[0], "n": free[1]} if free else None,
        "sectors": sectors,
        "income": income,
        "mission": mission,
        "endgame": endgame,
        "species": species,
    }
    card["text"] = {
        lang: {
            "cost": cost_text(cost, lang),
            "effect": join_ops(effect, lang),
            "free": free_text(free, lang),
            "mission": mission_text(mission, lang),
            "endgame": endgame_text(endgame, lang),
            "income": ("Income: " if lang == "en" else "收入：") + res_text(income, 1, lang),
        }
        for lang in ("en", "zh")
    }
    return card


# (id, en, zh, cost, effect, free, income, mission, endgame)
MAIN = [
    ("iss", "International Space Station", "国际空间站", {"credits": 2}, [g("energy", 3)], ("moves", 1), "energy", None, None),
    ("voyager", "Voyager", "旅行者号", {"energy": 1}, [g("moves", 3), g("score", 2)], ("moves", 1), "energy", m_trig("launch", [g("score", 2)], 2), None),
    ("hubble", "Hubble Space Telescope", "哈勃空间望远镜", {"credits": 2}, [sig(1), g("data", 1)], ("data", 1), "data", None, None),
    ("jwst", "James Webb Space Telescope", "詹姆斯·韦伯空间望远镜", {"credits": 3}, [sig(2), g("score", 2)], ("data", 1), "publicity", m_cond("sector_wins", 1, [g("score", 5)]), None),
    ("perseverance", "Perseverance", "毅力号", {"energy": 2}, [trace("planet"), g("score", 2)], ("energy", 1), "energy", None, None),
    ("lhc", "Large Hadron Collider", "大型强子对撞机", {"energy": 2}, [research("computer")], ("data", 1), "credits", None, None),
    ("kepler", "Kepler Space Telescope", "开普勒太空望远镜", {"credits": 2}, [sig(1, "earth"), g("data", 2)], ("data", 1), "data", None, None),
    ("cassini", "Cassini-Huygens", "卡西尼-惠更斯号", {"credits": 1, "energy": 1}, [launch(), g("moves", 2)], ("moves", 1), "credits", m_cond("orbiters", 2, [g("score", 5)]), None),
    ("juno", "Juno", "朱诺号", {"energy": 2}, [per("orbiters", 2)], ("energy", 1), "energy", None, None),
    ("new_horizons", "New Horizons", "新视野号", {"credits": 2}, [launch(True), g("moves", 2)], ("moves", 1), "credits", None, None),
    ("pioneer_10", "Pioneer 10", "先驱者10号", {"credits": 1}, [g("data", 2), g("score", 1)], ("credits", 1), "credits", None, None),
    ("galileo", "Galileo", "伽利略号", {"energy": 2}, [g("data", 2), g("score", 3)], ("energy", 1), "energy", None, None),
    ("rosetta", "Rosetta", "罗塞塔号", {"credits": 1, "energy": 1}, [place(2), g("score", 2)], ("data", 1), "data", m_trig("data_placed", [g("credits", 1)], 3), None),
    ("curiosity", "Curiosity", "好奇号", {"credits": 2}, [g("energy", 2), g("data", 1)], ("energy", 1), "energy", None, None),
    ("ingenuity", "Ingenuity", "机智号", {"energy": 1}, [g("moves", 2), g("score", 2)], ("moves", 1), "energy", None, None),
    ("opportunity", "Opportunity", "机遇号", {"credits": 1}, [g("credits", 3)], ("credits", 1), "credits", None, None),
    ("spirit", "Spirit", "勇气号", {"credits": 1}, [g("data", 2)], ("data", 1), "data", None, None),
    ("viking", "Viking", "维京号", {"credits": 2}, [trace("planet"), g("score", 2)], ("energy", 1), "energy", None, None),
    ("apollo_11", "Apollo 11", "阿波罗11号", {"credits": 2}, [g("publicity", 2), g("score", 3)], ("publicity", 1), "publicity", None, None),
    ("artemis", "Artemis", "阿尔忒弥斯计划", {"credits": 1, "energy": 1}, [tuck(1), g("score", 2)], ("cards", 1), "card", None, None),
    ("sputnik", "Sputnik 1", "斯普特尼克1号", {"credits": 1}, [g("publicity", 2)], ("publicity", 1), "publicity", None, None),
    ("vostok", "Vostok", "东方号", {"energy": 1}, [g("score", 3)], ("credits", 1), "credits", None, None),
    ("luna_2", "Luna 2", "月球2号", {"credits": 2}, [trace("planet")], ("moves", 1), "energy", None, None),
    ("change", "Chang'e", "嫦娥工程", {"credits": 2}, [g("data", 2), g("score", 2)], ("data", 1), "data", None, None),
    ("tianhe", "Tianhe Core Module", "天和核心舱", {"energy": 2}, [tuck(1), g("energy", 2)], ("energy", 1), "energy", None, None),
    ("tiangong", "Tiangong Space Station", "天宫空间站", {"credits": 2}, [place(3), g("score", 2)], ("data", 1), "data", m_cond("income_cards", 3, [g("score", 5)]), None),
    ("hayabusa2", "Hayabusa2", "隼鸟2号", {"credits": 1, "energy": 1}, [g("data", 3)], ("data", 1), "data", None, None),
    ("akatsuki", "Akatsuki", "晓号", {"credits": 2}, [sig(1), g("score", 3)], ("publicity", 1), "publicity", None, None),
    ("bepicolombo", "BepiColombo", "贝皮可伦坡号", {"credits": 1, "energy": 1}, [g("moves", 2), g("data", 2)], ("moves", 1), "data", None, None),
    ("solar_orbiter", "Solar Orbiter", "太阳轨道器", {"energy": 2}, [g("energy", 3), g("score", 2)], ("energy", 1), "energy", None, None),
    ("parker", "Parker Solar Probe", "帕克太阳探测器", {"credits": 1}, [g("energy", 2)], ("energy", 1), "energy", None, None),
    ("soho", "SOHO", "太阳和日球层探测器", {"credits": 1}, [sig(1, "earth")], ("data", 1), "data", None, None),
    ("dawn", "Dawn", "黎明号", {"credits": 2}, [launch(), g("moves", 2)], ("moves", 1), "credits", None, None),
    ("messenger", "MESSENGER", "信使号", {"credits": 1, "energy": 1}, [g("score", 3), g("data", 1)], ("data", 1), "data", None, None),
    ("magellan", "Magellan", "麦哲伦号", {"credits": 2}, [per("orbiters", 2)], ("moves", 1), "credits", None, {"what": "orbiters", "points": 2, "cap": 5}),
    ("ulysses", "Ulysses", "尤利西斯号", {"energy": 1}, [g("moves", 3)], ("moves", 1), "energy", None, None),
    ("wise", "WISE", "广域红外巡天探测器", {"credits": 1}, [g("data", 2)], ("data", 1), "data", None, None),
    ("tess", "TESS", "凌日系外行星巡天卫星", {"credits": 2}, [sig(1), g("data", 1)], ("data", 1), "data", None, None),
    ("gaia", "Gaia", "盖亚", {"energy": 2}, [g("data", 3), g("score", 2)], ("data", 1), "data", None, None),
    ("euclid", "Euclid", "欧几里得", {"credits": 3}, [sig(2)], ("data", 1), "publicity", m_trig("signal", [g("score", 1)], 3), None),
    ("planck", "Planck", "普朗克卫星", {"energy": 2}, [research("telescope")], ("data", 1), "credits", None, None),
    ("herschel", "Herschel", "赫歇尔空间天文台", {"credits": 2}, [g("data", 3)], ("data", 1), "data", None, None),
    ("lisa_pathfinder", "LISA Pathfinder", "LISA探路者", {"energy": 2}, [research("probe")], ("moves", 1), "energy", None, None),
    ("ligo", "LIGO", "激光干涉引力波天文台", {"credits": 3}, [sig(2, "earth")], ("data", 1), "publicity", None, None),
    ("icecube", "IceCube", "冰立方中微子天文台", {"energy": 1}, [g("data", 2), g("score", 1)], ("data", 1), "data", None, None),
    ("antares", "ANTARES", "ANTARES中微子望远镜", {"credits": 2}, [sig(1), g("data", 1)], ("data", 1), "data", None, None),
    ("alma", "ALMA", "阿塔卡马大型毫米波阵", {"credits": 2}, [sig(2)], ("data", 1), "data", None, None),
    ("vla", "Very Large Array", "甚大天线阵", {"credits": 2}, [sig(2, "earth")], ("credits", 1), "credits", None, None),
    ("arecibo", "Arecibo Observatory", "阿雷西博天文台", {"credits": 1}, [sig(1), g("score", 2)], ("publicity", 1), "publicity", None, None),
    ("fast", "FAST", "500米口径球面射电望远镜", {"credits": 3}, [sig(3)], ("data", 1), "data", m_cond("sector_wins", 2, [g("score", 6)]), None),
    ("green_bank", "Green Bank Telescope", "绿岸望远镜", {"credits": 1, "energy": 1}, [sig(2, "earth")], ("data", 1), "data", None, None),
    ("vlt", "Very Large Telescope", "甚大望远镜", {"credits": 2}, [g("data", 3)], ("data", 1), "data", None, None),
    ("keck", "Keck Observatory", "凯克天文台", {"energy": 2}, [sig(2)], ("data", 1), "data", None, None),
    ("subaru", "Subaru Telescope", "昴星团望远镜", {"credits": 1}, [g("data", 2), g("score", 1)], ("data", 1), "data", None, None),
    ("eht", "Event Horizon Telescope", "事件视界望远镜", {"energy": 2}, [sig(1), g("score", 4)], ("publicity", 1), "publicity", None, None),
    ("ska", "Square Kilometre Array", "平方公里阵", {"credits": 3}, [sig(2), g("data", 2)], ("data", 1), "data", None, None),
    ("breakthrough_listen", "Breakthrough Listen", "突破聆听", {"credits": 1}, [sig(1), g("data", 1)], ("data", 1), "data", m_trig("signal", [g("data", 1)], 3), None),
    ("seti_at_home", "SETI@home", "SETI@home", {"energy": 1}, [place(2), g("score", 2)], ("data", 1), "data", None, None),
    ("allen_array", "Allen Telescope Array", "艾伦望远镜阵", {"credits": 2}, [sig(2, "earth"), g("score", 1)], ("data", 1), "data", None, None),
    ("mro", "Mars Reconnaissance Orbiter", "火星勘测轨道飞行器", {"credits": 1, "energy": 1}, [per("orbiters", 1), g("data", 1)], ("moves", 1), "credits", None, None),
    ("mars_pathfinder", "Mars Pathfinder", "火星探路者", {"credits": 1}, [launch(), g("score", 2)], ("moves", 1), "credits", None, None),
    ("mars_express", "Mars Express", "火星快车", {"credits": 2}, [per("landers", 2)], ("energy", 1), "energy", None, {"what": "landers", "points": 2, "cap": 5}),
    ("exomars", "ExoMars", "火星生物学计划", {"energy": 2}, [trace("planet"), g("data", 1)], ("data", 1), "data", None, None),
    ("venus_express", "Venus Express", "金星快车", {"credits": 1}, [g("data", 2)], ("moves", 1), "data", None, None),
    ("europa_clipper", "Europa Clipper", "木卫二快船", {"energy": 2}, [trace("planet"), g("score", 3)], ("energy", 1), "energy", m_cond("landers", 1, [g("score", 4)]), None),
    ("dragonfly", "Dragonfly", "蜻蜓号", {"credits": 3}, [trace("planet"), g("data", 2)], ("energy", 1), "energy", None, None),
    ("juice", "JUICE", "木星冰卫星探测器", {"credits": 2}, [g("moves", 2), g("data", 2)], ("moves", 1), "data", None, None),
    ("psyche", "Psyche", "灵神号", {"credits": 1, "energy": 1}, [g("credits", 3), g("data", 1)], ("credits", 1), "credits", None, None),
    ("osiris_rex", "OSIRIS-REx", "奥西里斯-REx", {"credits": 2}, [g("data", 3), g("score", 2)], ("data", 1), "data", None, None),
    ("stardust", "Stardust", "星尘号", {"credits": 1}, [g("data", 2), g("credits", 1)], ("data", 1), "data", None, None),
    ("deep_impact", "Deep Impact", "深度撞击号", {"credits": 2}, [sig(1), g("score", 3)], ("publicity", 1), "publicity", None, None),
    ("genesis", "Genesis", "起源号", {"energy": 1}, [tuck(1), g("data", 1)], ("data", 1), "data", None, None),
    ("rubin", "Vera C. Rubin Observatory", "薇拉·鲁宾天文台", {"credits": 2}, [g("data", 2), g("score", 3)], ("data", 1), "publicity", None, None),
    ("tpf", "Terrestrial Planet Finder", "类地行星探测者", {"credits": 3}, [trace("signal"), sig(1)], ("data", 1), "data", None, None),
    ("darwin", "Darwin Mission", "达尔文任务", {"energy": 2}, [trace("signal"), g("score", 2)], ("data", 1), "data", None, None),
    ("msr", "Mars Sample Return", "火星采样返回", {"energy": 3}, [trace("planet"), g("data", 2), g("score", 3)], ("energy", 1), "energy", None, None),
    ("dsn", "Deep Space Network", "深空网", {"credits": 2}, [g("moves", 3), g("score", 2)], ("moves", 1), "credits", None, None),
    ("rtg", "Radioisotope Generator", "放射性同位素热电机", {"credits": 1}, [g("energy", 3)], ("energy", 1), "energy", None, None),
    ("ion_drive", "Ion Propulsion", "离子推进", {"credits": 2}, [g("moves", 4)], ("moves", 1), "credits", None, None),
    ("gravity_assist", "Gravity Assist", "引力弹弓", {"energy": 1}, [g("moves", 3), g("score", 1)], ("moves", 1), "energy", m_trig("orbit", [g("energy", 1)], 2), None),
    ("astrobiology", "Astrobiology Institute", "天体生物学研究所", {"credits": 2}, [trace("data"), g("score", 2)], ("data", 1), "data", None, None),
    ("exoplanet_archive", "Exoplanet Archive", "系外行星档案", {"credits": 1}, [g("data", 2), g("score", 1)], ("data", 1), "data", None, None),
    ("biosig_lab", "Biosignature Lab", "生物特征实验室", {"energy": 2}, [trace("data"), g("data", 1)], ("data", 1), "energy", None, None),
    ("cryo_em", "Cryo-EM Suite", "冷冻电镜平台", {"credits": 2}, [tuck(1), g("data", 2)], ("data", 1), "data", None, None),
    ("supercomputer", "Supercomputing Cluster", "超算集群", {"energy": 2}, [place(3), g("score", 2)], ("energy", 1), "energy", None, {"what": "techs", "points": 2, "cap": 6}),
    ("open_data", "Open Science Data", "开放科学数据", {"credits": 1}, [place(2), g("credits", 2)], ("credits", 1), "credits", None, None),
    ("citizen_science", "Citizen Science", "公民科学", {"credits": 1}, [g("publicity", 2), g("data", 1)], ("publicity", 1), "publicity", None, None),
    ("consortium", "University Consortium", "大学联盟", {"credits": 2}, [tuck(1), g("publicity", 2)], ("cards", 1), "publicity", None, None),
    ("venture_capital", "Venture Capital", "风险投资", {"energy": 1}, [g("credits", 5)], ("credits", 1), "credits", None, None),
    ("agency_grant", "Space Agency Grant", "航天局拨款", {"credits": 1}, [g("credits", 3), g("energy", 1)], ("credits", 1), "credits", None, None),
    ("outreach", "Public Outreach", "公众科普", {"energy": 1}, [g("publicity", 3)], ("publicity", 1), "publicity", None, None),
    ("documentary", "Documentary Deal", "纪录片合约", {"credits": 1}, [g("publicity", 2), g("score", 2)], ("publicity", 1), "publicity", None, None),
    ("crowdfunding", "Crowdfunding", "众筹", {"credits": 1}, [g("credits", 2), g("publicity", 1)], ("credits", 1), "credits", None, None),
    ("patent_portfolio", "Patent Portfolio", "专利组合", {"energy": 2}, [tuck(1), g("credits", 3)], ("credits", 1), "credits", None, None),
    ("spin_off", "Spin-off Company", "衍生公司", {"credits": 2}, [tuck(1), g("score", 3)], ("cards", 1), "card", m_cond("income_cards", 4, [g("score", 6)]), None),
    ("data_center", "Data Center Expansion", "数据中心扩建", {"credits": 2}, [research("computer")], ("energy", 1), "credits", None, None),
    ("quantum", "Quantum Computing", "量子计算", {"credits": 3}, [research("computer"), g("score", 3)], ("data", 1), "publicity", None, None),
    ("nextgen_rocket", "Next-Generation Rocket", "下一代火箭", {"credits": 2}, [research("probe")], ("moves", 1), "credits", None, None),
    ("auto_lander", "Autonomous Lander", "自主着陆器", {"energy": 2}, [research("probe"), g("score", 2)], ("energy", 1), "energy", None, None),
    ("deep_field", "Deep Field Survey", "深场巡天", {"credits": 2}, [sig(2), g("data", 1)], ("data", 1), "data", None, None),
    ("spectral", "Spectral Analysis", "光谱分析", {"energy": 1}, [place(2), g("score", 2)], ("data", 1), "data", None, None),
    ("interferometry", "Radio Interferometry", "射电干涉", {"credits": 1}, [sig(1, "earth"), g("data", 1)], ("data", 1), "data", None, None),
    ("sample_analysis", "Sample Analysis", "样本分析", {"energy": 1}, [g("data", 2), g("score", 2)], ("data", 1), "data", None, None),
    ("mission_control", "Mission Control Center", "任务控制中心", {"credits": 2}, [tuck(1), g("moves", 2)], ("moves", 1), "credits", None, None),
    ("tracking_station", "Tracking Station", "跟踪站", {"credits": 1}, [g("moves", 2), g("score", 2)], ("moves", 1), "credits", None, None),
    ("sample_return", "Sample Return Capsule", "样本返回舱", {"energy": 2}, [per("landers", 2)], ("energy", 1), "energy", None, None),
    ("telescope_array", "Optical Telescope Array", "光学望远镜阵列", {"credits": 2}, [per("sector_wins", 3)], ("data", 1), "data", None, {"what": "sector_wins", "points": 3, "cap": 4}),
    ("research_network", "Research Network", "科研网络", {"credits": 2}, [per("tech_types", 2)], ("credits", 1), "credits", None, None),
    ("long_baseline", "Long-Baseline Interferometry", "长基线干涉测量", {"energy": 2}, [per("traces", 2)], ("data", 1), "data", None, {"what": "traces", "points": 2, "cap": 6}),
    ("budget_office", "Budget Office", "预算办公室", {"credits": 1}, [tuck(1), g("credits", 2)], ("credits", 1), "credits", None, None),
    ("fellowship", "Postdoctoral Fellowship", "博士后奖学金", {"energy": 1}, [tuck(1), g("publicity", 1)], ("publicity", 1), "publicity", None, None),
    ("press_office", "Press Office", "新闻办公室", {"credits": 1}, [g("publicity", 2), g("score", 1)], ("publicity", 1), "publicity", m_trig("trace", [g("publicity", 1)], 3), None),
    ("planetary_defense", "Planetary Defense Office", "行星防御办公室", {"credits": 2}, [g("score", 3), g("energy", 1)], ("energy", 1), "energy", None, {"what": "figures_on_board", "points": 2, "cap": 5}),
    ("sample_vault", "Sample Vault", "样本库", {"energy": 2}, [g("data", 2), g("score", 3)], ("data", 1), "data", None, None),
    ("orbital_depot", "Orbital Propellant Depot", "轨道推进剂库", {"credits": 2}, [g("energy", 2), g("moves", 2)], ("energy", 1), "energy", None, None),
    ("cubesat_swarm", "CubeSat Swarm", "立方星群", {"credits": 1}, [sig(1), g("moves", 1)], ("moves", 1), "credits", None, None),
    ("lidar_mapping", "Lidar Mapping", "激光雷达测绘", {"energy": 1}, [g("data", 2), g("moves", 1)], ("data", 1), "data", None, None),
    ("sample_cache", "Sample Cache", "样本缓存", {"credits": 1, "energy": 1}, [place(2), g("data", 1)], ("data", 1), "data", None, None),
    ("mission_archive", "Mission Archive", "任务档案", {"credits": 1}, [row(), g("score", 1)], ("cards", 1), "card", None, None),
    ("open_tender", "Open Tender", "公开招标", {"energy": 1}, [row(), g("credits", 2)], ("cards", 1), "card", None, None),
    ("peer_review", "Peer Review", "同行评审", {"credits": 1}, [place(2), g("publicity", 1)], ("publicity", 1), "publicity", m_cond("missions", 1, [g("score", 5)]), None),
    ("data_sharing", "Data Sharing Agreement", "数据共享协议", {"credits": 1}, [g("data", 2), g("publicity", 1)], ("data", 1), "publicity", None, None),
    ("lab_expansion", "Laboratory Expansion", "实验室扩建", {"energy": 2}, [tuck(1), g("score", 3)], ("energy", 1), "energy", None, None),
]

# Species cards: 6 per species, stronger than the main deck.
SPECIES = {
    "mascamites": [
        ("masc_echo", "Mascamite Echo", "马斯卡米特回声", {"credits": 1}, [sig(2), g("score", 2)], ("data", 1)),
        ("masc_chorus", "Mascamite Chorus", "拟态合唱", {"energy": 1}, [sig(1), g("data", 2), g("score", 2)], ("data", 1)),
        ("masc_mimic", "Signal Mimicry", "信号拟态", {"credits": 1}, [sig(1, "earth"), g("publicity", 2)], ("publicity", 1)),
        ("masc_carrier", "Carrier Wave", "载波", {"energy": 1}, [sig(2)], ("moves", 1)),
        ("masc_pattern", "Pattern Library", "模式库", {"credits": 2}, [place(3), g("score", 3)], ("data", 1)),
        ("masc_whisper", "Whisper Network", "低语网络", {"credits": 2}, [sig(2), g("data", 1)], ("data", 1)),
    ],
    "exertians": [
        ("ex_push", "Exertian Overdrive", "埃克塞提安超载", {"energy": 1}, [launch(True), g("moves", 2)], ("energy", 1)),
        ("ex_harvest", "Exertian Harvest", "强行采集", {"credits": 1}, [trace("planet"), g("score", 3)], ("energy", 1)),
        ("ex_foundry", "Exertian Foundry", "异星铸造厂", {"credits": 2}, [g("energy", 3), g("moves", 2)], ("energy", 1)),
        ("ex_siege", "Relentless Survey", "不留余地的勘测", {"energy": 2}, [per("figures_on_board", 2)], ("moves", 1)),
        ("ex_drill", "Deep Drill", "深层钻探", {"credits": 1, "energy": 1}, [g("data", 3), g("score", 3)], ("data", 1)),
        ("ex_expedition", "Exertian Expedition", "埃克塞提安远征队", {"credits": 2}, [launch(), g("moves", 3)], ("moves", 1)),
    ],
    "oumuamua": [
        ("oum_drift", "Interstellar Drift", "星际漂流", {"energy": 1}, [g("moves", 4), g("score", 1)], ("moves", 1)),
        ("oum_slingshot", "Hyperbolic Slingshot", "双曲线弹弓", {"credits": 1}, [g("moves", 3), g("data", 1)], ("moves", 1)),
        ("oum_trace", "Visitor's Wake", "来访者的尾迹", {"energy": 1}, [trace("planet"), g("moves", 1)], ("moves", 1)),
        ("oum_beacon", "Nomad Beacon", "游牧信标", {"credits": 2}, [sig(2), g("moves", 1)], ("data", 1)),
        ("oum_relay", "Passing Relay", "掠过中继", {"credits": 1}, [g("moves", 2), g("publicity", 2)], ("publicity", 1)),
        ("oum_return", "Return Trajectory", "回归轨道", {"energy": 2}, [launch(), g("moves", 3)], ("moves", 1)),
    ],
    "centaurians": [
        ("cen_listen", "Centaurian Listener", "半人马座监听站", {"credits": 1}, [sig(2, "earth"), g("score", 2)], ("data", 1)),
        ("cen_beacon", "Centaurian Beacon", "半人马座信标", {"energy": 1}, [sig(2), g("publicity", 1)], ("publicity", 1)),
        ("cen_code", "Shared Cipher", "共享密码", {"credits": 2}, [place(3), sig(1)], ("data", 1)),
        ("cen_gift", "Centaurian Gift", "半人马座的礼物", {"energy": 1}, [research("telescope")], ("data", 1)),
        ("cen_map", "Centaurian Star Map", "半人马座星图", {"credits": 1}, [g("data", 3), g("score", 2)], ("data", 1)),
        ("cen_dialogue", "First Dialogue", "第一次对话", {"credits": 2}, [trace("signal"), g("score", 3)], ("publicity", 1)),
    ],
    "anomalies": [
        ("ano_glitch", "Anomalous Glitch", "异常扰动", {"energy": 1}, [g("data", 2), g("energy", 2)], ("data", 1)),
        ("ano_void", "Void Reading", "虚空读数", {"credits": 1}, [trace("data"), g("score", 3)], ("data", 1)),
        ("ano_fold", "Metric Fold", "度规折叠", {"credits": 2}, [g("moves", 3), g("data", 2)], ("moves", 1)),
        ("ano_pulse", "Pulsed Anomaly", "脉冲异常", {"credits": 1}, [sig(1), place(2)], ("data", 1)),
        ("ano_mirror", "Mirror Signal", "镜像信号", {"energy": 1}, [g("publicity", 2), g("data", 2)], ("publicity", 1)),
        ("ano_tear", "Spacetime Tear", "时空裂隙", {"energy": 2}, [trace("any"), g("score", 3)], ("energy", 1)),
    ],
}


def main():
    cards = []
    for index, entry in enumerate(MAIN):
        card_id, en, zh, cost, effect, free, income, mission, endgame = entry
        cards.append(build(card_id, en, zh, cost, effect, free, income, mission, endgame, None, index))
    index = 1000
    for species, entries in SPECIES.items():
        for card_id, en, zh, cost, effect, free in entries:
            cards.append(build(card_id, en, zh, cost, effect, free, "publicity", None, None, species, index))
            index += 1
    ids = [card["id"] for card in cards]
    if len(ids) != len(set(ids)):
        raise SystemExit("duplicate card ids")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"cards": cards}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    main_count = sum(1 for card in cards if not card["species"])
    print(f"wrote {len(cards)} cards ({main_count} main, {len(cards) - main_count} species) to {OUT}")


if __name__ == "__main__":
    main()
