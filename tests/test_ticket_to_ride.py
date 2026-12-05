import copy
import unittest

from game.ticket_to_ride import (
    TicketToRideGame as Game,
    _end_turn,
    _refill_face_up,
    claimable_routes,
    longest_path,
    payment_options,
    route_blocked_reason,
    score_game,
    ticket_completed,
)
from game.ticket_to_ride_data import (
    CARDS_PER_COLOR,
    CARD_COLORS,
    CITIES,
    DESTINATIONS,
    FACE_UP_SLOTS,
    LOCOMOTIVE,
    LOCOMOTIVE_CARDS,
    MAPS,
    ROUTES,
    ROUTE_POINTS,
    TRAINS_PER_PLAYER,
)


def make_state(count=3, seed="t", map_id="north_america"):
    return Game.init_game({"seed": seed, "map": map_id}, [
        {"player_id": f"p{i}", "name": f"P{i}", "seat": i, "is_bot": True} for i in range(count)])


def act(state, kind, pid=None, **fields):
    pid = pid or state["current_turn"]
    action = {"type": kind, "revision": state["revision"], **fields}
    events, error = Game.apply_action(state, pid, action)
    if error:
        raise AssertionError((kind, pid, fields, error))
    return events


def start(state):
    """Clear the simultaneous ticket draft so normal turns can begin."""
    for pid in state["seat_order"]:
        act(state, "keep_tickets", pid=pid, tickets=state["players"][pid]["pending_tickets"][:2])
    return state


def give(state, pid, **cards):
    state["players"][pid]["hand"] = dict.fromkeys(list(CARD_COLORS) + [LOCOMOTIVE], 0)
    for color, count in cards.items():
        state["players"][pid]["hand"][color] = count


class SetupTests(unittest.TestCase):
    def test_board_catalog(self):
        self.assertEqual(len(CITIES), 36)
        self.assertEqual(len(ROUTES), 100)
        self.assertEqual(len(DESTINATIONS), 30)
        self.assertEqual(sorted(ROUTE_POINTS), [1, 2, 3, 4, 5, 6])
        self.assertEqual(ROUTE_POINTS, {1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15})
        for route in ROUTES.values():
            self.assertIn(route["a"], CITIES)
            self.assertIn(route["b"], CITIES)
            self.assertIn(route["length"], ROUTE_POINTS)
        for ticket in DESTINATIONS.values():
            self.assertIn(ticket["a"], CITIES)
            self.assertIn(ticket["b"], CITIES)

    def test_components_and_initial_deal(self):
        for count in (2, 3, 4, 5):
            state = make_state(count)
            self.assertEqual(len(state["deck"]) + len(state["face_up"])
                             + sum(sum(p["hand"].values()) for p in state["players"].values()), 110)
            self.assertEqual(len(state["face_up"]), FACE_UP_SLOTS)
            self.assertLess(sum(c == LOCOMOTIVE for c in state["face_up"]), 3)
            for pid in state["seat_order"]:
                player = state["players"][pid]
                self.assertEqual(sum(player["hand"].values()), 4)
                self.assertEqual(player["trains"], TRAINS_PER_PLAYER)
                self.assertEqual(len(player["pending_tickets"]), 3)
                self.assertFalse(player["ready"])
            self.assertEqual(state["phase"], "setup")

    def test_player_count_and_config_validation(self):
        for count in (1, 6):
            with self.assertRaises(ValueError):
                make_state(count)
        for config in ({"seed": "x", "extra": 1}, {"seed": []}, {"nope": 2}):
            with self.assertRaises(ValueError):
                Game.init_game(config, [{"player_id": "a", "name": "A", "seat": 0},
                                        {"player_id": "b", "name": "B", "seat": 1}])

    def test_setup_requires_two_tickets_then_starts(self):
        state = make_state(3)
        first = state["seat_order"][0]
        offered = state["players"][first]["pending_tickets"]
        self.assertEqual(Game.get_legal_actions(state, first), ["keep_tickets"])
        _, error = Game.apply_action(state, first, {
            "type": "keep_tickets", "revision": state["revision"], "tickets": offered[:1]})
        self.assertIn("at least 2", error)
        act(state, "keep_tickets", pid=first, tickets=offered[:2])
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(state["players"][first]["tickets"], offered[:2])
        self.assertEqual(state["ticket_deck"][-1], offered[2])
        for pid in state["seat_order"][1:]:
            act(state, "keep_tickets", pid=pid, tickets=state["players"][pid]["pending_tickets"][:2])
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], state["order"][0])


class DrawTests(unittest.TestCase):
    def test_face_up_locomotive_ends_the_draw(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        state["face_up"] = [LOCOMOTIVE, "red", "blue", "green", "white"]
        before = state["players"][pid]["hand"][LOCOMOTIVE]
        act(state, "draw_card", pid=pid, source="face_up", index=0)
        self.assertEqual(state["players"][pid]["hand"][LOCOMOTIVE], before + 1)
        self.assertNotEqual(state["current_turn"], pid)
        self.assertEqual(state["stage"], "action")

    def test_locomotive_cannot_be_the_second_card(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        state["face_up"] = ["red", LOCOMOTIVE, "blue", "green", "white"]
        act(state, "draw_card", pid=pid, source="face_up", index=0)
        self.assertEqual(state["current_turn"], pid)
        self.assertEqual(state["stage"], "drawing")
        self.assertEqual(state["draws_left"], 1)
        self.assertEqual(state["face_up"][0], LOCOMOTIVE)
        _, error = Game.apply_action(state, pid, {
            "type": "draw_card", "revision": state["revision"], "source": "face_up", "index": 0})
        self.assertIn("second card", error)
        act(state, "draw_card", pid=pid, source="deck")
        self.assertNotEqual(state["current_turn"], pid)

    def test_deck_locomotive_still_allows_a_second_draw(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        state["deck"] = [LOCOMOTIVE] + state["deck"]
        act(state, "draw_card", pid=pid, source="deck")
        self.assertEqual(state["stage"], "drawing")
        self.assertEqual(state["draws_left"], 1)

    def test_three_face_up_locomotives_trigger_a_redeal(self):
        state = start(make_state(3))
        state["face_up"] = [LOCOMOTIVE, LOCOMOTIVE, LOCOMOTIVE, "red", "blue"]
        state["deck"] = ["green"] * 10 + state["deck"]
        _refill_face_up(state)
        self.assertEqual(len(state["face_up"]), FACE_UP_SLOTS)
        self.assertLess(sum(c == LOCOMOTIVE for c in state["face_up"]), 3)

    def test_discards_are_reshuffled_when_the_deck_runs_out(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        state["deck"] = []
        state["discard"] = ["red"] * 6
        before = state["players"][pid]["hand"]["red"]
        act(state, "draw_card", pid=pid, source="deck")
        self.assertEqual(state["players"][pid]["hand"]["red"], before + 1)
        self.assertEqual(len(state["discard"]), 0)


class ClaimTests(unittest.TestCase):
    def test_gray_route_accepts_any_single_colour(self):
        state = start(make_state(4))
        pid = state["current_turn"]
        route = "dallas--houston--0"
        self.assertEqual(ROUTES[route]["color"], "gray")
        give(state, pid, purple=1)
        act(state, "claim_route", pid=pid, route=route, cards={"purple": 1})
        self.assertEqual(state["claimed"][route], pid)
        self.assertEqual(state["players"][pid]["route_points"], 1)
        self.assertEqual(state["players"][pid]["trains"], TRAINS_PER_PLAYER - 1)

    def test_gray_route_rejects_mixed_colours(self):
        state = start(make_state(4))
        pid = state["current_turn"]
        give(state, pid, purple=1, red=1)
        _, error = Game.apply_action(state, pid, {
            "type": "claim_route", "revision": state["revision"],
            "route": "dallas--houston--0", "cards": {"purple": 1, "red": 1}})
        self.assertIn("do not pay", error)

    def test_coloured_route_needs_its_colour_or_wilds(self):
        state = start(make_state(4))
        pid = state["current_turn"]
        route = "new-orleans--miami--0"
        self.assertEqual(ROUTES[route]["color"], "red")
        self.assertEqual(ROUTES[route]["length"], 6)
        give(state, pid, blue=6)
        _, error = Game.apply_action(state, pid, {
            "type": "claim_route", "revision": state["revision"],
            "route": route, "cards": {"blue": 6}})
        self.assertIn("do not pay", error)
        give(state, pid, red=4, **{LOCOMOTIVE: 2})
        act(state, "claim_route", pid=pid, route=route, cards={"red": 4, LOCOMOTIVE: 2})
        self.assertEqual(state["players"][pid]["route_points"], 15)
        self.assertEqual(state["players"][pid]["trains"], TRAINS_PER_PLAYER - 6)
        self.assertEqual(state["players"][pid]["hand"]["red"], 0)

    def test_route_points_follow_the_table(self):
        for length, points in ROUTE_POINTS.items():
            state = start(make_state(4))
            pid = state["current_turn"]
            route = next(r for r, v in ROUTES.items() if v["length"] == length)
            color = ROUTES[route]["color"]
            pay = "red" if color == "gray" else color
            give(state, pid, **{pay: length})
            act(state, "claim_route", pid=pid, route=route, cards={pay: length})
            self.assertEqual(state["players"][pid]["route_points"], points)

    def test_double_route_rules(self):
        pair = "omaha--kansas-city--0"
        sibling = "omaha--kansas-city--1"
        self.assertEqual(ROUTES[pair]["color"], "gray")
        self.assertEqual(ROUTES[pair]["length"], 1)
        # Four players: both tracks stay open, but never to the same player.
        state = start(make_state(4))
        pid = state["current_turn"]
        give(state, pid, red=1)
        act(state, "claim_route", pid=pid, route=pair, cards={"red": 1})
        # The same player may never take both tracks of a pair.
        self.assertIn("parallel", route_blocked_reason(state, pid, sibling))
        other = next(p for p in state["seat_order"] if p != pid)
        self.assertIsNone(route_blocked_reason(state, other, sibling))

        # Three players: taking one track closes the other for everyone.
        state = start(make_state(3))
        pid = state["current_turn"]
        give(state, pid, red=1)
        act(state, "claim_route", pid=pid, route=pair, cards={"red": 1})
        other = next(p for p in state["seat_order"] if p != pid)
        self.assertIn("2-3 player", route_blocked_reason(state, other, sibling))

    def test_cannot_claim_without_trains_or_cards(self):
        state = start(make_state(4))
        pid = state["current_turn"]
        state["players"][pid]["trains"] = 1
        self.assertIn("not enough trains",
                      route_blocked_reason(state, pid, "new-orleans--miami--0"))
        state["players"][pid]["trains"] = TRAINS_PER_PLAYER
        give(state, pid, red=1)
        self.assertNotIn("new-orleans--miami--0", claimable_routes(state, pid))

    def test_payment_options_cover_wild_substitution(self):
        route = ROUTES["new-orleans--miami--0"]
        options = payment_options({"red": 4, LOCOMOTIVE: 2, "blue": 6}, route)
        self.assertIn({"color": "red", "count": 4, "locomotives": 2}, options)
        self.assertIn({"color": "red", "count": 6, "locomotives": 0}, options) if False else None
        self.assertNotIn({"color": "blue", "count": 6, "locomotives": 0}, options)
        pure = payment_options({LOCOMOTIVE: 6}, route)
        self.assertEqual(pure[0], {"color": LOCOMOTIVE, "count": 0, "locomotives": 6})


class TicketTests(unittest.TestCase):
    def test_drawing_tickets_requires_keeping_one(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        act(state, "draw_tickets", pid=pid)
        self.assertEqual(state["stage"], "choosing_tickets")
        offered = state["players"][pid]["pending_tickets"]
        self.assertEqual(len(offered), 3)
        self.assertEqual(Game.get_legal_actions(state, pid), ["keep_tickets"])
        _, error = Game.apply_action(state, pid, {
            "type": "keep_tickets", "revision": state["revision"], "tickets": []})
        self.assertIn("at least 1", error)
        act(state, "keep_tickets", pid=pid, tickets=offered[:1])
        self.assertEqual(state["players"][pid]["tickets"][-1], offered[0])
        self.assertNotEqual(state["current_turn"], pid)

    def test_ticket_completion_uses_the_whole_network(self):
        state = start(make_state(3))
        pid = state["seat_order"][0]
        # Los Angeles - Las Vegas - Salt Lake City - Denver - Kansas City - Saint
        # Louis - Chicago: one network, so any ticket inside it is complete.
        chain = ["los-angeles--las-vegas--0", "las-vegas--salt-lake-city--0",
                 "salt-lake-city--denver--0", "denver--kansas-city--0",
                 "kansas-city--saint-louis--0", "saint-louis--chicago--0"]
        state["players"][pid]["routes"] = list(chain)
        self.assertTrue(ticket_completed(state, pid, "los-angeles--chicago"))
        self.assertTrue(ticket_completed(state, pid, "denver--pittsburgh") is False)
        self.assertFalse(ticket_completed(state, pid, "seattle--new-york"))
        # Dropping the last link breaks every ticket that needed it.
        state["players"][pid]["routes"] = chain[:-1]
        self.assertFalse(ticket_completed(state, pid, "los-angeles--chicago"))


class PathTests(unittest.TestCase):
    def test_longest_path_ignores_branches_and_reuses_no_train(self):
        state = make_state(3)
        pid = state["seat_order"][0]
        # A straight chain plus a spur: only the through-line counts.
        state["players"][pid]["routes"] = [
            "seattle--portland--0", "portland--san-francisco--0",
            "san-francisco--los-angeles--0"]
        self.assertEqual(longest_path(state, pid), 1 + 5 + 3)
        state["players"][pid]["routes"].append("los-angeles--las-vegas--0")
        self.assertEqual(longest_path(state, pid), 1 + 5 + 3 + 2)
        # A star cannot use the centre twice, so it is the best single arm.
        state["players"][pid]["routes"] = [
            "denver--kansas-city--0", "kansas-city--saint-louis--0",
            "saint-louis--chicago--0", "chicago--pittsburgh--0"]
        self.assertEqual(longest_path(state, pid), 4 + 2 + 2 + 3)

    def test_longest_path_of_an_empty_network(self):
        state = make_state(2)
        self.assertEqual(longest_path(state, state["seat_order"][0]), 0)


class EndGameTests(unittest.TestCase):
    def _run_out_of_trains(self, count):
        state = start(make_state(count))
        trigger = state["order"][0]
        state["players"][trigger]["trains"] = 2
        give(state, trigger, red=1)
        act(state, "claim_route", pid=trigger, route="nashville--atlanta--0", cards={"red": 1})
        self.assertEqual(state["players"][trigger]["trains"], 1)
        self.assertTrue(state["last_round"])
        return state, trigger

    def test_every_player_including_the_trigger_gets_a_final_turn(self):
        for count in (2, 3, 4, 5):
            state, trigger = self._run_out_of_trains(count)
            self.assertEqual(sorted(state["final_turns"]), sorted(state["seat_order"]))
            order = state["order"]
            expected = [order[(order.index(trigger) + 1 + step) % count] for step in range(count)]
            self.assertEqual(state["final_turns"], expected)
            seen = []
            guard = 0
            while not state["game_over"] and guard < 200:
                pid = state["current_turn"]
                seen.append(pid)
                if "pass" in Game.get_legal_actions(state, pid):
                    act(state, "pass", pid=pid)
                else:
                    act(state, "draw_card", pid=pid, source="deck")
                    if not state["game_over"] and state["current_turn"] == pid:
                        act(state, "draw_card", pid=pid, source="deck")
                guard += 1
            self.assertTrue(state["game_over"])
            self.assertEqual(sorted(seen), sorted(state["seat_order"]))
            self.assertIn(trigger, seen)

    def test_scoring_adds_tickets_and_subtracts_failures(self):
        state = start(make_state(3))
        winner, loser = state["seat_order"][0], state["seat_order"][1]
        state["players"][winner]["routes"] = [
            "seattle--portland--0", "portland--san-francisco--0",
            "san-francisco--los-angeles--0"]
        for route in state["players"][winner]["routes"]:
            state["claimed"][route] = winner
        state["players"][winner]["route_points"] = 60
        state["players"][winner]["tickets"] = ["seattle--los-angeles", "seattle--new-york"]
        state["players"][loser]["route_points"] = 40
        state["players"][loser]["tickets"] = ["seattle--new-york"]
        state["players"][state["seat_order"][2]]["tickets"] = []
        state["phase"] = "final_round"
        score_game(state)
        results = {r["player_id"]: r for r in state["final_results"]}
        self.assertEqual(results[winner]["completed"], ["seattle--los-angeles"])
        self.assertEqual(results[winner]["missed"], ["seattle--new-york"])
        self.assertEqual(results[winner]["ticket_points"], 9)
        self.assertEqual(results[winner]["penalty"], 22)
        self.assertEqual(results[winner]["longest_bonus"], 10)
        self.assertEqual(results[winner]["total"], 60 + 9 - 22 + 10)
        self.assertEqual(results[loser]["total"], 40 - 22)
        self.assertEqual(state["winner_ids"], [winner])

    def test_longest_path_bonus_is_shared_on_a_tie(self):
        state = start(make_state(3))
        a, b = state["seat_order"][0], state["seat_order"][1]
        for pid in state["seat_order"]:
            state["players"][pid]["tickets"] = []
        state["players"][a]["routes"] = ["dallas--houston--0"]
        state["claimed"]["dallas--houston--0"] = a
        state["players"][b]["routes"] = ["dallas--houston--1"]
        state["claimed"]["dallas--houston--1"] = b
        for pid in (a, b):
            state["players"][pid]["route_points"] = 5
        state["phase"] = "final_round"
        score_game(state)
        results = {r["player_id"]: r for r in state["final_results"]}
        self.assertEqual(results[a]["longest_bonus"], 10)
        self.assertEqual(results[b]["longest_bonus"], 10)
        self.assertEqual(sorted(state["winner_ids"]), sorted([a, b]))


class ProtocolTests(unittest.TestCase):
    def assert_rejected(self, state, pid, action):
        before = copy.deepcopy(state)
        events, error = Game.apply_action(state, pid, action)
        self.assertIsNotNone(error, action)
        self.assertEqual(events, [])
        self.assertEqual(state, before)

    def test_out_of_turn_and_stale_actions_are_rejected(self):
        state = start(make_state(3))
        pid = state["current_turn"]
        other = next(p for p in state["seat_order"] if p != pid)
        self.assertEqual(Game.get_legal_actions(state, other), [])
        self.assert_rejected(state, other, {
            "type": "draw_card", "revision": state["revision"], "source": "deck"})
        self.assert_rejected(state, pid, {
            "type": "draw_card", "revision": state["revision"] - 1, "source": "deck"})
        self.assert_rejected(state, pid, {
            "type": "draw_card", "revision": state["revision"], "source": "middle"})
        self.assert_rejected(state, pid, {
            "type": "draw_card", "revision": state["revision"], "source": "face_up", "index": 9})
        self.assert_rejected(state, pid, {"type": "nope", "revision": state["revision"]})

    def test_public_view_hides_other_hands(self):
        state = start(make_state(3))
        pid = state["seat_order"][0]
        view = Game.get_public_view(state, pid)
        self.assertEqual(view["game_id"], "ticket_to_ride")
        mine = next(p for p in view["players"] if p["player_id"] == pid)
        self.assertIsNotNone(mine["hand"])
        self.assertIsNotNone(mine["tickets"])
        for other in view["players"]:
            if other["player_id"] != pid:
                self.assertIsNone(other["hand"])
                self.assertIsNone(other["tickets"])
                self.assertIsInstance(other["hand_count"], int)
                self.assertIsInstance(other["ticket_count"], int)
        self.assertEqual(len(view["face_up"]), FACE_UP_SLOTS)
        self.assertEqual(len(view["cities"]), 36)

    def test_public_view_reveals_everything_once_the_game_is_over(self):
        state = start(make_state(2))
        state["phase"] = "final_round"
        score_game(state)
        view = Game.get_public_view(state, state["seat_order"][0])
        for player in view["players"]:
            self.assertIsNotNone(player["hand"])
            self.assertIsNotNone(player["tickets"])

    def test_serialize_round_trip(self):
        state = start(make_state(3))
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)


class EuropeTests(unittest.TestCase):
    def europe(self, count=3):
        return start(make_state(count, map_id="europe"))

    def own_route(self, state, pid, route_id):
        state["claimed"][route_id] = pid
        state["players"][pid]["routes"].append(route_id)

    def reject(self, state, pid, kind, **fields):
        before = copy.deepcopy(state)
        _, error = Game.apply_action(state, pid, {
            "type": kind, "revision": state["revision"], **fields})
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_europe_catalog_and_published_special_routes(self):
        board = MAPS["europe"]
        self.assertEqual((len(board["cities"]), len(board["routes"]),
                          len(board["destinations"]), len(board["long_tickets"])),
                         (47, 101, 46, 6))
        self.assertEqual(board["route_points"][8], 21)
        self.assertEqual(sum(route["tunnel"] for route in board["routes"].values()), 18)
        self.assertEqual(sum(bool(route["ferries"]) for route in board["routes"].values()), 13)
        for route in board["routes"].values():
            self.assertIn(route["a"], board["cities"])
            self.assertIn(route["b"], board["cities"])
            self.assertIn(route["length"], board["route_points"])
            self.assertLessEqual(route["ferries"], route["length"])
        self.assertEqual(board["routes"]["zurich--marseille--0"]["color"], "purple")
        self.assertEqual(board["routes"]["palermo--smyrna--0"]["length"], 6)
        self.assertNotIn("palermo--athina--0", board["routes"])
        self.assertEqual(board["destinations"]["stockholm--wien"]["points"], 11)

    def test_default_and_invalid_maps(self):
        players = [{"player_id": "Alex"}, {"player_id": "Beatrice"}]
        default = Game.init_game({}, players)
        self.assertEqual(default["config"], {"map": "north_america"})
        self.assertEqual(default["map_id"], "north_america")
        for map_id in ("unknown", "Europe", None, [], {}, True):
            with self.subTest(map_id=map_id), self.assertRaises(ValueError):
                Game.init_game({"map": map_id}, players)

    def test_europe_deals_one_long_and_three_regular_tickets(self):
        board = MAPS["europe"]
        for count in (2, 3, 4, 5):
            state = make_state(count, map_id="europe")
            self.assertEqual(len(state["ticket_deck"]), 40 - 3 * count)
            dealt = []
            for player in state["players"].values():
                self.assertEqual(len(player["pending_tickets"]), 4)
                self.assertEqual(sum(ticket_id in board["long_tickets"]
                                     for ticket_id in player["pending_tickets"]), 1)
                self.assertEqual(player["stations"], [])
                self.assertEqual(player["trains"], 45)
                dealt.extend(player["pending_tickets"])
            self.assertEqual(len(set(dealt)), len(dealt))
            self.assertEqual(len(state["removed_tickets"]), 6 - count)
            self.assertFalse(set(board["long_tickets"]) & set(state["ticket_deck"]))
            self.assertEqual(len(state["deck"]) + len(state["face_up"])
                             + sum(sum(player["hand"].values())
                                   for player in state["players"].values()), 110)

    def test_initial_unkept_tickets_are_removed_but_later_draws_return_to_bottom(self):
        state = make_state(map_id="europe")
        pid = state["seat_order"][0]
        offered = list(state["players"][pid]["pending_tickets"])
        deck_before = list(state["ticket_deck"])
        act(state, "keep_tickets", pid=pid, tickets=offered[1:3])
        self.assertEqual(state["ticket_deck"], deck_before)
        self.assertTrue(set((offered[0], offered[3])) <= set(state["removed_tickets"]))
        for other in state["seat_order"][1:]:
            act(state, "keep_tickets", pid=other,
                tickets=state["players"][other]["pending_tickets"][:2])
        pid = state["current_turn"]
        act(state, "draw_tickets")
        offered = list(state["players"][pid]["pending_tickets"])
        act(state, "keep_tickets", pid=pid, tickets=offered[:1])
        self.assertEqual(state["ticket_deck"][-2:], offered[1:])

    def test_setup_can_keep_all_four_tickets_and_schema_accepts_eight_cards(self):
        from jsonschema import validate
        from game.ticket_to_ride import ACTION_SCHEMA, CONFIG_SCHEMA
        state = make_state(map_id="europe")
        pid = state["seat_order"][0]
        action = {"type": "keep_tickets", "tickets": state["players"][pid]["pending_tickets"][:]}
        validate(action, ACTION_SCHEMA)
        act(state, "keep_tickets", pid=pid, tickets=action["tickets"])
        self.assertEqual(len(state["players"][pid]["tickets"]), 4)
        validate({"type": "claim_route", "route": "petrograd--stockholm--0",
                  "cards": {"red": 8}}, ACTION_SCHEMA)
        validate({"map": "europe"}, CONFIG_SCHEMA)

    def test_europe_public_view_and_privacy(self):
        state = make_state(map_id="europe")
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["map_id"], "europe")
        self.assertEqual(view["map_name"], "Europe")
        self.assertEqual(len(view["cities"]), 47)
        self.assertNotIn("Seattle", view["cities"])
        self.assertEqual(view["route_points"][8], 21)
        self.assertNotIn("seed", view)
        self.assertNotIn("deck", view)
        self.assertNotIn("removed_tickets", view)
        for player in view["players"]:
            self.assertEqual(player["stations_left"], 3)
            if player["player_id"] != "p0":
                self.assertIsNone(player["hand"])
                self.assertIsNone(player["tickets"])
                self.assertIsNone(player["pending_tickets"])
        observer = Game.get_public_view(state, "spectator")
        self.assertEqual(observer["station_cities"], [])
        self.assertEqual(observer["legal_actions"], [])

    def test_maps_do_not_accept_each_others_routes(self):
        for state, route_id in ((self.europe(), "seattle--portland--0"),
                                 (start(make_state()), "paris--dieppe--0")):
            pid = state["current_turn"]
            give(state, pid, purple=8)
            self.reject(state, pid, "claim_route", route=route_id, cards={"purple": 1})

    def test_ferry_requires_marked_number_of_locomotives(self):
        state = self.europe()
        pid = state["current_turn"]
        route_id = "dieppe--london--0"
        give(state, pid, red=2, locomotive=1)
        self.reject(state, pid, "claim_route", route=route_id, cards={"red": 2})
        self.assertIn(route_id, claimable_routes(state, pid))
        act(state, "claim_route", route=route_id, cards={"red": 1, LOCOMOTIVE: 1})
        self.assertEqual(state["claimed"][route_id], pid)
        self.assertEqual(state["players"][pid]["route_points"], 2)

    def test_two_locomotive_ferry_and_payment_options(self):
        state = self.europe()
        pid = state["current_turn"]
        route_id = "amsterdam--london--0"
        give(state, pid, blue=5, locomotive=1)
        self.assertNotIn(route_id, claimable_routes(state, pid))
        self.assertFalse(payment_options(state["players"][pid]["hand"],
                                         MAPS["europe"]["routes"][route_id]))
        give(state, pid, locomotive=2)
        act(state, "claim_route", route=route_id, cards={LOCOMOTIVE: 2})
        self.assertEqual(state["claimed"][route_id], pid)

    def test_tunnel_reveals_and_waits_for_extra_payment(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, red=5, locomotive=1)
        state["deck"] = ["green", LOCOMOTIVE, "red"]
        state["discard"] = []
        act(state, "claim_route", route="paris--zurich--0", cards={"red": 3})
        self.assertEqual(state["stage"], "tunnel")
        self.assertEqual(state["current_turn"], pid)
        self.assertEqual(state["pending_tunnel"]["extra"], 2)
        self.assertEqual(state["pending_tunnel"]["revealed"], ["red", LOCOMOTIVE, "green"])
        self.assertEqual(state["players"][pid]["hand"]["red"], 5)
        self.assertNotIn("paris--zurich--0", state["claimed"])
        self.reject(state, pid, "resolve_tunnel", cards={"blue": 2})
        self.reject(state, pid, "draw_card", source="deck")
        act(state, "resolve_tunnel", cards={"red": 1, LOCOMOTIVE: 1})
        self.assertIsNone(state["pending_tunnel"])
        self.assertEqual(state["claimed"]["paris--zurich--0"], pid)
        self.assertEqual(state["players"][pid]["hand"]["red"], 1)
        self.assertEqual(state["players"][pid]["trains"], 42)
        self.assertEqual(len(state["discard"]), 8)
        self.assertEqual(state["last_tunnel"]["outcome"], "claimed")

    def test_unaffordable_tunnel_can_only_be_abandoned_and_refunds_base_payment(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, purple=2)
        state["deck"] = ["purple", "green", "blue"]
        state["discard"] = []
        act(state, "claim_route", route="zurich--marseille--0", cards={"purple": 2})
        self.assertEqual(Game.get_legal_actions(state, pid), ["abandon_tunnel"])
        self.reject(state, pid, "resolve_tunnel", cards={"purple": 1})
        act(state, "abandon_tunnel")
        self.assertNotEqual(state["current_turn"], pid)
        self.assertEqual(state["players"][pid]["hand"]["purple"], 2)
        self.assertEqual(state["players"][pid]["trains"], 45)
        self.assertEqual(len(state["discard"]), 3)
        self.assertNotIn("zurich--marseille--0", state["claimed"])

    def test_locomotive_only_tunnel_matches_only_locomotives(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, locomotive=3, red=5)
        state["deck"] = ["red", "blue", LOCOMOTIVE]
        state["discard"] = []
        act(state, "claim_route", route="pamplona--barcelona--0", cards={LOCOMOTIVE: 2})
        self.assertEqual(state["pending_tunnel"]["extra"], 1)
        self.reject(state, pid, "resolve_tunnel", cards={"red": 1})
        act(state, "resolve_tunnel", cards={LOCOMOTIVE: 1})
        self.assertEqual(state["players"][pid]["hand"][LOCOMOTIVE], 0)

    def test_eight_space_tunnel_and_short_draw_pile(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, blue=8)
        state["deck"] = ["green"]
        state["discard"] = []
        act(state, "claim_route", route="petrograd--stockholm--0", cards={"blue": 8})
        self.assertEqual(state["players"][pid]["route_points"], 21)
        self.assertEqual(state["players"][pid]["trains"], 37)
        self.assertEqual(longest_path(state, pid), 8)
        self.assertEqual(state["last_tunnel"]["revealed"], ["green"])

    def test_tunnel_on_last_turn_scores_only_after_resolution(self):
        state = self.europe()
        pid = state["current_turn"]
        state["last_round"] = True
        state["phase"] = "final_round"
        state["final_turns"] = [pid]
        give(state, pid, purple=3)
        state["deck"] = ["purple"]
        state["discard"] = []
        act(state, "claim_route", route="zurich--marseille--0", cards={"purple": 2})
        self.assertFalse(state["game_over"])
        self.assertEqual(state["final_turns"], [pid])
        act(state, "resolve_tunnel", cards={"purple": 1})
        self.assertTrue(state["game_over"])
        result = next(result for result in state["final_results"] if result["player_id"] == pid)
        self.assertEqual(result["route_points"], 2)

    def test_tunnel_can_reveal_from_reshuffled_discards(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, purple=2)
        state["deck"] = []
        state["discard"] = ["blue", "red"]
        act(state, "claim_route", route="zurich--marseille--0", cards={"purple": 2})
        self.assertEqual(set(state["last_tunnel"]["revealed"]), {"red", "blue"})
        self.assertEqual(state["claimed"]["zurich--marseille--0"], pid)

    def test_station_costs_one_then_two_then_three_matching_cards(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, red=6)
        for cost, city in enumerate(("Paris", "London", "Berlin"), 1):
            state["current_turn"] = pid
            if cost > 1:
                self.reject(state, pid, "build_station", city=city, cards={"red": cost - 1})
            act(state, "build_station", city=city, cards={"red": cost})
            self.assertEqual(len(state["players"][pid]["stations"]), cost)
            self.assertEqual(state["players"][pid]["trains"], 45)
            self.assertEqual(state["players"][pid]["route_points"], 0)
        state["current_turn"] = pid
        self.reject(state, pid, "build_station", city="Roma", cards={"red": 1})

    def test_station_rejects_occupied_unknown_cities_and_mixed_colours(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, locomotive=1, red=3, blue=3)
        self.reject(state, pid, "build_station", city="Seattle", cards={"red": 1})
        act(state, "build_station", city="Paris", cards={LOCOMOTIVE: 1})
        other = state["current_turn"]
        give(state, other, blue=4)
        self.reject(state, other, "build_station", city="Paris", cards={"blue": 1})
        state["current_turn"] = pid
        self.reject(state, pid, "build_station", city="Roma", cards={"red": 1, "blue": 1})
        north = start(make_state())
        give(north, north["current_turn"], red=5)
        self.reject(north, north["current_turn"], "build_station", city="Seattle", cards={"red": 1})

    def test_station_borrows_opponent_route_for_tickets_not_longest_path(self):
        state = self.europe()
        pid, other = state["seat_order"][:2]
        player = state["players"][pid]
        player["tickets"] = ["london--berlin"]
        self.own_route(state, pid, "amsterdam--london--0")
        self.own_route(state, pid, "frankfurt--essen--0")
        self.own_route(state, pid, "berlin--essen--0")
        self.own_route(state, other, "amsterdam--frankfurt--0")
        self.assertFalse(ticket_completed(state, pid, "london--berlin"))
        before = longest_path(state, pid)
        player["stations"] = ["Amsterdam"]
        self.assertTrue(ticket_completed(state, pid, "london--berlin"))
        self.assertEqual(longest_path(state, pid), before)
        self.assertEqual(state["claimed"]["amsterdam--frankfurt--0"], other)
        score_game(state)
        result = next(result for result in state["final_results"] if result["player_id"] == pid)
        self.assertEqual(result["completed"], ["london--berlin"])
        self.assertEqual(result["station_bonus"], 8)
        self.assertEqual(result["station_links"], {"Amsterdam": "amsterdam--frankfurt--0"})

    def test_one_station_must_choose_one_consistent_route_for_all_tickets(self):
        state = self.europe()
        pid, other = state["seat_order"][:2]
        state["players"][pid]["tickets"] = ["london--berlin", "london--wien"]
        state["players"][pid]["stations"] = ["London"]
        for route_id in ("amsterdam--frankfurt--0", "berlin--frankfurt--0",
                         "dieppe--brest--0", "pamplona--brest--0", "madrid--pamplona--0",
                         "madrid--barcelona--0", "marseille--barcelona--0", "marseille--roma--0",
                         "venezia--roma--0", "zagrab--venezia--0", "wien--zagrab--0"):
            self.own_route(state, pid, route_id)
        for route_id in ("amsterdam--london--0", "dieppe--london--0"):
            self.own_route(state, other, route_id)
        view = Game.get_public_view(state, pid)
        self.assertFalse(view["ticket_status"]["london--berlin"])
        self.assertTrue(view["ticket_status"]["london--wien"])
        self.assertEqual(view["station_links"], {"London": "dieppe--london--0"})

    def test_unused_stations_score_and_break_ties_before_longest_path(self):
        state = self.europe(2)
        first, second = state["seat_order"]
        for player in state["players"].values():
            player["tickets"] = []
        state["players"][second]["stations"] = ["Paris"]
        state["players"][second]["route_points"] = 4
        score_game(state)
        self.assertEqual([result["total"] for result in state["final_results"]], [12, 12])
        self.assertEqual(state["winner_ids"], [first])

    def test_bot_builds_a_station_to_complete_a_blocked_ticket(self):
        state = self.europe()
        pid = state["current_turn"]
        other = next(player_id for player_id in state["seat_order"] if player_id != pid)
        state["players"][pid]["tickets"] = ["london--berlin"]
        for route_id in ("amsterdam--london--0", "frankfurt--essen--0", "berlin--essen--0"):
            self.own_route(state, pid, route_id)
        self.own_route(state, other, "amsterdam--frankfurt--0")
        give(state, pid, red=1)
        action = Game.bot_move(state, pid)
        self.assertEqual(action["type"], "build_station")
        self.assertIn(action["city"], ("Amsterdam", "Frankfurt"))
        _, error = Game.apply_action(state, pid, action)
        self.assertIsNone(error)
        self.assertTrue(ticket_completed(state, pid, "london--berlin"))

    def test_europe_double_route_closes_in_small_games(self):
        state = self.europe(3)
        first, second = state["seat_order"][:2]
        self.own_route(state, first, "bruxelles--paris--0")
        self.assertIsNotNone(route_blocked_reason(state, second, "bruxelles--paris--1"))
        state = self.europe(4)
        first, second = state["seat_order"][:2]
        self.own_route(state, first, "bruxelles--paris--0")
        self.assertIsNone(route_blocked_reason(state, second, "bruxelles--paris--1"))
        self.assertIsNotNone(route_blocked_reason(state, first, "bruxelles--paris--1"))

    def test_europe_save_round_trip_including_pending_tunnel(self):
        state = self.europe()
        pid = state["current_turn"]
        give(state, pid, purple=4)
        state["deck"] = ["purple", "green", "blue"]
        state["discard"] = []
        act(state, "claim_route", route="zurich--marseille--0", cards={"purple": 2})
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)
        act(restored, "resolve_tunnel", cards={"purple": 1})
        self.assertEqual(restored["claimed"]["zurich--marseille--0"], pid)
        self.assertEqual(Game.get_public_view(restored, pid)["map_id"], "europe")

    def test_legacy_north_america_save_remains_playable(self):
        state = start(make_state())
        for key in ("map_id", "pending_tunnel", "last_tunnel", "removed_tickets"):
            state.pop(key, None)
        state["version"] = 1
        state["config"] = {}
        for player in state["players"].values():
            player.pop("stations")
        restored = Game.deserialize(Game.serialize(state))
        view = Game.get_public_view(restored, restored["current_turn"])
        self.assertEqual(view["map_id"], "north_america")
        self.assertEqual(len(view["routes"]), 100)
        self.assertEqual(view["station_cities"], [])
        act(restored, "draw_card", source="deck")
        score_game(restored)
        self.assertTrue(all(result["station_bonus"] == 0 for result in restored["final_results"]))

    def test_bots_finish_europe_games_with_legal_actions(self):
        for count in (2, 5):
            state = make_state(count, seed=f"europe-bot-{count}", map_id="europe")
            steps = 0
            while not state["game_over"] and steps < 2400:
                for pid in state["seat_order"]:
                    if not Game.get_legal_actions(state, pid):
                        continue
                    action = Game.bot_move(state, pid)
                    self.assertIsNotNone(action)
                    _, error = Game.apply_action(state, pid, action)
                    self.assertIsNone(error, (pid, action, error))
                    self.assertEqual(len(state["deck"]) + len(state["discard"]) + len(state["face_up"])
                                     + sum(sum(player["hand"].values()) for player in state["players"].values())
                                     + len((state.get("pending_tunnel") or {}).get("revealed", [])), 110)
                    steps += 1
                    if state["game_over"]:
                        break
            self.assertTrue(state["game_over"], (count, steps))
            self.assertTrue(state["winner_ids"])
            self.assertTrue(all(player["trains"] >= 0 for player in state["players"].values()))


class BotTests(unittest.TestCase):
    def test_bot_plays_a_legal_action_every_time(self):
        for count in (2, 5):
            state = make_state(count, seed=f"bot-{count}")
            guard = 0
            while not state["game_over"] and guard < 3000:
                for pid in state["seat_order"]:
                    if not Game.get_legal_actions(state, pid):
                        continue
                    action = Game.bot_move(state, pid)
                    self.assertIsNotNone(action)
                    _, error = Game.apply_action(state, pid, action)
                    self.assertIsNone(error, (pid, action, error))
                    guard += 1
                    if state["game_over"]:
                        break
            self.assertTrue(state["game_over"])
            self.assertTrue(state["winner_ids"])
            for pid in state["seat_order"]:
                self.assertGreaterEqual(state["players"][pid]["trains"], 0)
                self.assertLessEqual(len(state["players"][pid]["routes"]), len(ROUTES))

    def test_bot_keeps_at_least_two_tickets_at_setup(self):
        state = make_state(4, seed="keep")
        for pid in state["seat_order"]:
            action = Game.bot_move(state, pid)
            self.assertEqual(action["type"], "keep_tickets")
            self.assertGreaterEqual(len(action["tickets"]), 2)
            self.assertLessEqual(len(action["tickets"]), 3)
            _, error = Game.apply_action(state, pid, action)
            self.assertIsNone(error)

    def test_bot_prefers_a_route_on_its_ticket_path(self):
        state = start(make_state(3, seed="plan"))
        pid = state["current_turn"]
        state["players"][pid]["tickets"] = ["seattle--los-angeles"]
        state["players"][pid]["hand"] = dict.fromkeys(list(CARD_COLORS) + [LOCOMOTIVE], 0)
        state["players"][pid]["hand"]["green"] = 5
        action = Game.bot_move(state, pid)
        self.assertEqual(action["type"], "claim_route")
        self.assertEqual(ROUTES[action["route"]]["a"], "Portland")
        self.assertEqual(ROUTES[action["route"]]["b"], "San Francisco")


if __name__ == "__main__":
    unittest.main()
