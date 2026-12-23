"""Built-in Deception bots speak: once per phase, from their own view only."""

import asyncio
import copy
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

import app
from game import deception
from game.deception import DeceptionGame as Game
from game.deception_data import LOCATIONS
from tests.test_deception_agent import (
    _act, _crime, _discussion, _messages, _request, _state,
)
from tests.test_room_session import DummySio

ALL_BOTS = {'p0', 'p1', 'p2', 'p3', 'p4', 'p5'}


def _move(state, pid):
    move = Game.bot_move(state, pid)
    if move:
        move.pop('delay_ms', None)
    return move


def _play(state, pid, move):
    fields = {key: value for key, value in move.items()
              if key not in ('type', 'case_token', 'round')}
    return _act(state, pid, move['type'], **fields)


def _named_players(text, state):
    return [pid for pid, meta in state['meta'].items()
            if meta['name'] in text and pid != state['forensic_id']]


class DeceptionBotSpeechTests(unittest.TestCase):
    def test_every_non_forensic_bot_speaks_once_in_discussion(self):
        state = _state(bots=ALL_BOTS)
        _discussion(state)
        forensic = state['forensic_id']
        self.assertEqual(_move(state, forensic)['type'], 'start_presentations')
        for pid in state['order']:
            if pid == forensic:
                continue
            move = _move(state, pid)
            self.assertEqual(move['type'], 'discuss', (pid, move))
            self.assertTrue(1 <= len(move['text'].strip()) <= 300)
            _play(state, pid, move)
            self.assertNotEqual((_move(state, pid) or {}).get('type'), 'discuss')
        self.assertEqual(len(_messages(state)), 5)
        self.assertTrue(all(entry['phase'] == 'discussion' for entry in _messages(state)))

    def test_culprit_bots_never_point_at_the_solution_or_allies(self):
        state = _state(bots={'p1', 'p5'})
        _discussion(state)
        murderer = 'p5'
        for pid in ('p1', 'p5'):
            targets = set()
            for _ in range(12):
                probe = copy.deepcopy(state)
                text = _move(probe, pid)['text']
                # Only one named player per line, so the set of names is the target set.
                targets.update(_named_players(text, state))
            self.assertNotIn(murderer, targets, pid)
            self.assertNotIn('p1', targets, pid)
            self.assertTrue(targets, pid)

    def test_witness_bot_names_only_its_suspects(self):
        state = _state(bots={'p2'})
        _discussion(state)
        text = _move(state, 'p2')['text']
        suspects = [pid for pid, role in state['roles'].items() if role in ('murderer', 'accomplice')]
        self.assertEqual(set(_named_players(text, state)) & set(suspects), set(_named_players(text, state)))
        self.assertTrue(_named_players(text, state))

    def test_investigator_bot_names_another_player_with_two_cards(self):
        state = _state(bots={'p3'})
        _discussion(state)
        text = _move(state, 'p3')['text']
        targets = _named_players(text, state)
        self.assertTrue(targets and 'p3' not in targets)
        player = next(p for p in Game.get_public_view(state, 'p3')['players'] if p['player_id'] == targets[0])
        self.assertTrue(any(card['zh'] in text for card in player['means']))
        self.assertTrue(any(card['zh'] in text for card in player['clues']))

    def test_bots_stay_quiet_while_the_forensic_is_marking(self):
        state = _state(bots={'p0', 'p3', 'p5'})
        _crime(state)
        _act(state, 'p0', 'choose_location', tile_id=__import__('game.deception_data', fromlist=['LOCATIONS']).LOCATIONS[0]['id'])
        _act(state, 'p0', 'place_marker', tile_id=state['scenes'][0]['id'], option=0)
        self.assertEqual(state['phase'], 'evidence')
        for pid in ('p3', 'p5'):
            self.assertNotEqual((_move(state, pid) or {}).get('type'), 'discuss')

    def test_agent_decision_keeps_the_builtin_bot_quiet(self):
        state = _state(bots={'p1', 'p3', 'p4'})
        _discussion(state)
        request = _request(state, 'p5')  # the murderer sponsor may reach the culprit bot
        self.assertEqual((request.role, request.context['seat']), ('suspect', 'p1'))
        deception._agent_apply(state, request, {'action': 'pass'})
        self.assertNotEqual((_move(state, 'p1') or {}).get('type'), 'discuss')
        # Seats the Agent has not decided for keep their rule-based line.
        self.assertEqual(_move(state, 'p4')['type'], 'discuss')

    def test_builtin_speech_stops_the_agent_from_repeating_it(self):
        state = _state(bots={'p1', 'p3'})
        _discussion(state)
        _play(state, 'p1', _move(state, 'p1'))
        request = _request(state, 'p5')
        self.assertEqual(request.context['seat'], 'p3')
        self.assertEqual(request.context['scope'], 'discussion')

    def test_reversal_culprits_talk_once_before_the_murderer_guesses(self):
        state = _state(bots={'p1', 'p5'})
        _discussion(state)
        solution = state['solution']
        _act(state, 'p3', 'accuse', target_id=solution['player_id'],
             means_id=solution['means_id'], clue_id=solution['clue_id'])
        self.assertEqual(state['phase'], 'reversal')
        move = _move(state, 'p1')
        self.assertEqual(move['type'], 'discuss')
        self.assertIn('目击者', move['text'])
        _play(state, 'p1', move)
        self.assertIsNone(_move(state, 'p1'))
        move = _move(state, 'p5')
        self.assertEqual(move['type'], 'discuss')
        _play(state, 'p5', move)
        self.assertEqual(_move(state, 'p5')['type'], 'identify_witness')

    def test_builtin_bots_still_finish_a_full_game(self):
        for count, roles in ((4, False), (6, True)):
            with self.subTest(count=count):
                state = Game.init_game(
                    {'seed': 21, 'accomplice': roles, 'witness': roles},
                    [{'player_id': f'p{i}', 'name': f'P{i}', 'seat': i, 'is_bot': True}
                     for i in range(count)])
                for _ in range(400):
                    if state['game_over']:
                        break
                    for pid in state['order']:
                        move = _move(state, pid)
                        if move:
                            _play(state, pid, move)
                            break
                    else:
                        self.fail(('bots stuck', state['phase']))
                self.assertTrue(state['game_over'])
                self.assertTrue(any(entry['type'] == 'message' for entry in state['history']))


class DeceptionBotSpeechRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear(); app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in app.ROOMS.values():
            room.status = 'game_over'
        for _ in range(100):
            if not any(room.bot_running for room in app.ROOMS.values()):
                break
            await asyncio.sleep(0.02)
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear(); app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear(); app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def test_room_runner_broadcasts_builtin_bot_lines(self):
        await app.on_room_create('s0', {'name': 'Alice', 'game_type': 'deception',
                                       'config': {'seed': 7}, 'auto_save': True})
        room = app.ROOMS[app.SESSIONS['s0']['room_id']]
        for index in range(1, 4):
            await app.on_room_join(f's{index}', {'room_id': room.room_id, 'name': f'Player {index}'})
        for player in room.players:
            player.ready = True
        await app.on_room_start('s0', {})
        self.assertEqual(room.status, 'in_game')
        state = room.game_state
        murderer = next(pid for pid, role in state['roles'].items() if role == 'murderer')
        hand = state['hands'][murderer]
        _act(state, murderer, 'choose_crime', means_id=hand['means'][0], clue_id=hand['clues'][0])
        _act(state, state['forensic_id'], 'choose_location', tile_id=LOCATIONS[0]['id'])
        for tile in state['scenes']:
            _act(state, state['forensic_id'], 'place_marker', tile_id=tile['id'], option=0)
        self.assertEqual(state['phase'], 'discussion')
        # Every seat but the host becomes a bot so the runner drives the table.
        for player in room.players[1:]:
            player.is_bot = True
        real_bot_move = Game.bot_move

        def fast_bot_move(bot_state, bot_id):
            move = real_bot_move(bot_state, bot_id)
            if move:
                move.pop('delay_ms', None)
            return move

        with patch.object(Game, 'bot_move', fast_bot_move), \
             patch.object(app, '_emit_bot_progress', new_callable=AsyncMock), \
             patch.object(app, '_save_room_state'), \
             patch.object(app, '_schedule_game_timers'), \
             patch.object(app, '_sync_game_over_status', new_callable=AsyncMock):
            await app._maybe_run_bots(room)
            for _ in range(200):
                if any(entry['type'] == 'message' for entry in state['history']):
                    break
                await asyncio.sleep(0.02)
        room.status = 'game_over'
        messages = [entry for entry in state['history'] if entry['type'] == 'message']
        self.assertTrue(messages)
        self.assertEqual(messages[0]['phase'], 'discussion')
        self.assertIn(messages[0]['player_id'], {player.player_id for player in room.players[1:]})
        payloads = [emit['payload'] for emit in app.sio.emits if emit['event'] == 'game:state']
        self.assertTrue(any(entry['type'] == 'message' and entry['text'] == messages[0]['text']
                            for payload in payloads for entry in payload['view']['history']))


if __name__ == '__main__':
    unittest.main()
