"""Agent roles for Deception: sponsor-scoped visibility, per-seat turns, memory."""

import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch

import app
from game import deception
from game.agent_runtime import AgentConfig
from game.deception import DeceptionGame as Game
from game.deception_data import LOCATIONS

ROLES = {
    'p0': 'forensic', 'p1': 'accomplice', 'p2': 'witness',
    'p3': 'investigator', 'p4': 'investigator', 'p5': 'murderer',
}
BOTS = {'p0', 'p1', 'p2', 'p3', 'p4'}


def _players(bots=()):
    return [{'player_id': f'p{i}', 'name': f'P{i}', 'seat': i, 'is_bot': f'p{i}' in bots}
            for i in range(6)]


def _state(bots=()):
    """A six-seat case with fixed roles; p5 (the murderer) is human."""
    state = Game.init_game({'seed': 7, 'accomplice': True, 'witness': True}, _players(bots))
    state['roles'] = dict(ROLES)
    state['forensic_id'] = 'p0'
    order = state['order']
    index = order.index('p0')
    state['presentation_order'] = order[index + 1:] + order[:index]
    state['badges'] = {pid: pid != 'p0' for pid in order}
    return state


def _act(state, pid, kind, **fields):
    events, error = Game.apply_action(state, pid, {
        'type': kind, 'case_token': state['case_token'], 'round': state['round'], **fields})
    assert error is None, (kind, fields, error)
    return events


def _crime(state):
    hand = state['hands']['p5']
    _act(state, 'p5', 'choose_crime', means_id=hand['means'][0], clue_id=hand['clues'][0])


def _scene_setup(state):
    _crime(state)
    _act(state, 'p0', 'choose_location', tile_id=LOCATIONS[0]['id'])


def _discussion(state):
    _scene_setup(state)
    for tile in state['scenes']:
        _act(state, 'p0', 'place_marker', tile_id=tile['id'], option=0)
    assert state['phase'] == 'discussion'


def _request(state, sponsor_id):
    return deception._agent_request(state, [], sponsor_id=sponsor_id)


def _messages(state):
    return [entry for entry in state['history'] if entry['type'] == 'message']


class DeceptionAgentHookTests(unittest.TestCase):
    def test_roles_are_optional_and_removable(self):
        roles = Game.SERVER_HOOKS.agent_roles
        self.assertEqual([role.name for role in roles], ['investigator', 'suspect', 'forensic'])
        for role in roles:
            self.assertFalse(role.required)
            self.assertTrue(role.removable)
            self.assertEqual(role.output, 'structured')
            self.assertIsNotNone(role.fallback)

    def test_no_agent_turn_before_the_crime_is_set(self):
        state = _state(bots=BOTS)
        self.assertEqual(state['phase'], 'crime')
        self.assertIsNone(_request(state, 'p5'))
        self.assertIsNone(_request(state, None))
        state['game_over'] = True
        self.assertIsNone(_request(state, 'p5'))

    def test_forensic_bot_is_offered_only_to_a_sponsor_who_knows_the_solution(self):
        state = _state(bots={'p0'})
        _crime(state)
        self.assertEqual(state['phase'], 'scene_setup')
        # An investigator or a witness sponsor must never receive the answer.
        self.assertIsNone(_request(state, 'p3'))
        self.assertIsNone(_request(state, 'p2'))
        request = _request(state, 'p5')  # the murderer knows the solution
        self.assertIsNotNone(request)
        self.assertEqual(request.role, 'forensic')
        self.assertEqual(request.context['scope'], 'location')
        self.assertEqual(len(request.context['locations']), 4)
        self.assertEqual(request.context['private']['solution']['player_id'], 'p5')

    def test_investigator_sponsor_never_receives_hidden_state(self):
        state = _state(bots={'p0', 'p1', 'p2', 'p4'})
        _discussion(state)
        request = _request(state, 'p3')  # human investigator
        self.assertIsNotNone(request)
        # Only the other investigator bot is offered; the forensic, culprit,
        # and witness bots stay on the built-in strategy.
        self.assertEqual((request.role, request.context['seat']), ('investigator', 'p4'))
        self.assertEqual(request.context['private'], {'role': 'investigator'})
        blob = json.dumps(request.context, ensure_ascii=False)
        self.assertNotIn('"solution"', blob)
        self.assertNotIn('"allies"', blob)
        self.assertNotIn('"suspects"', blob)
        self.assertNotIn('public_solution', blob)
        self.assertNotIn('memo', blob)

    def test_sponsor_outside_the_seat_list_only_gets_investigator_bots(self):
        state = _state(bots={'p0', 'p1', 'p2', 'p3'})
        _discussion(state)
        request = _request(state, 'outsider')
        self.assertEqual((request.role, request.context['seat']), ('investigator', 'p3'))
        self.assertIsNone(_request(state, None))

    def test_witness_bot_needs_a_sponsor_who_knows_the_suspects(self):
        state = _state(bots={'p2'})
        _discussion(state)
        self.assertIsNone(_request(state, 'p3'))  # investigator cannot see the suspects
        request = _request(state, 'p1')  # accomplice knows the culprits
        self.assertEqual((request.role, request.context['seat']), ('investigator', 'p2'))
        self.assertEqual([item['player_id'] for item in request.context['private']['suspects']],
                         ['p1', 'p5'])

    def test_forensic_bot_runs_one_call_per_tile(self):
        state = _state(bots={'p0'})
        _crime(state)
        request = _request(state, 'p5')
        deception._agent_apply(state, request, {
            'action': 'choose_location', 'tile_id': LOCATIONS[0]['id']})
        self.assertEqual(state['phase'], 'evidence')
        scopes = []
        for _ in range(6):
            request = _request(state, 'p5')
            self.assertEqual(request.role, 'forensic')
            self.assertTrue(request.context['scope'].startswith('marker:'))
            self.assertIsNotNone(request.context['pending_tile'])
            scopes.append(request.context['scope'])
            events = deception._agent_apply(state, request, {
                'action': 'place_marker', 'tile_id': request.context['pending_tile']['id'], 'option': 1})
            self.assertEqual(events[0]['payload']['type'], 'marker')
        self.assertEqual(len(set(scopes)), 6)
        self.assertTrue(all(tile['marker'] == 1 for tile in state['scenes']))
        self.assertEqual(state['phase'], 'discussion')
        self.assertIsNone(_request(state, 'p5'))

    def test_discussion_gives_every_bot_one_turn_then_stops(self):
        state = _state(bots={'p1', 'p2', 'p3', 'p4'})
        _discussion(state)
        seen = []
        for index in range(10):
            request = _request(state, 'p5')
            if request is None:
                break
            seen.append((request.role, request.context['seat']))
            deception._agent_apply(state, request, {
                'action': 'discuss', 'text': f'msg {index}', 'note': f'note {index}'})
        self.assertEqual(seen, [('suspect', 'p1'), ('investigator', 'p2'),
                                ('investigator', 'p3'), ('investigator', 'p4')])
        self.assertIsNone(_request(state, 'p5'))
        self.assertEqual(len(_messages(state)), 4)

    def test_presentation_serves_only_the_current_speaker(self):
        state = _state(bots={'p1', 'p3'})
        _discussion(state)
        _act(state, 'p0', 'start_presentations')
        self.assertEqual(state['current_turn'], 'p1')
        request = _request(state, 'p5')
        self.assertEqual((request.role, request.context['scope'], request.context['seat']),
                         ('suspect', 'presentation', 'p1'))
        deception._agent_apply(state, request, {'action': 'pass'})
        self.assertIsNone(_request(state, 'p5'))  # p2 is human
        _act(state, 'p1', 'end_presentation')
        self.assertEqual(state['current_turn'], 'p2')
        self.assertIsNone(_request(state, 'p5'))  # the human speaker is never replaced
        _act(state, 'p2', 'end_presentation')
        self.assertEqual(state['current_turn'], 'p3')
        request = _request(state, 'p5')
        self.assertEqual((request.context['scope'], request.context['seat']), ('presentation', 'p3'))

    def test_apply_records_public_message_and_private_note(self):
        state = _state(bots={'p3'})
        _discussion(state)
        request = _request(state, 'p5')
        self.assertEqual(request.context['your_notes'], [])
        events = deception._agent_apply(state, request, {
            'action': 'discuss', 'text': '  我怀疑 P2 的冰锥  ', 'note': '冰锥 + 冷'})
        self.assertEqual(events[0]['payload']['type'], 'message')
        self.assertEqual(events[0]['payload']['player_id'], 'p3')
        self.assertEqual(_messages(state)[-1]['text'], '我怀疑 P2 的冰锥')
        self.assertEqual(state['agent']['memo']['p3'][-1]['note'], '冰锥 + 冷')
        # Bookkeeping never reaches any player's view.
        for viewer in state['order'] + ['spectator']:
            blob = json.dumps(Game.get_public_view(state, viewer), ensure_ascii=False)
            self.assertNotIn('memo', blob)
            self.assertNotIn('冰锥 + 冷', blob)
        # The same seat's next turn carries its own notes and earlier words.
        _act(state, 'p0', 'start_presentations')
        for pid in ('p1', 'p2'):
            _act(state, pid, 'end_presentation')
        request = _request(state, 'p5')
        self.assertEqual(request.context['seat'], 'p3')
        self.assertEqual(request.context['your_notes'][-1]['note'], '冰锥 + 冷')
        self.assertEqual(request.context['your_messages'], ['我怀疑 P2 的冰锥'])
        self.assertEqual(request.context['discussion'][-1]['speaker_id'], 'p3')

    def test_agent_accusation_uses_the_badge_and_solves_the_case(self):
        state = _state(bots={'p3'})
        _discussion(state)
        state['config']['witness'] = False
        _act(state, 'p0', 'start_presentations')
        for pid in ('p1', 'p2'):
            _act(state, pid, 'end_presentation')
        request = _request(state, 'p5')
        self.assertEqual(request.context['seat'], 'p3')
        self.assertNotIn('solution', request.context['private'])
        solution = state['solution']
        events = deception._agent_apply(state, request, {
            'action': 'accuse', 'target_id': solution['player_id'],
            'means_id': solution['means_id'], 'clue_id': solution['clue_id']})
        self.assertTrue(events[0]['payload']['correct'])
        self.assertFalse(state['badges']['p3'])
        self.assertTrue(state['game_over'])
        self.assertEqual(state['winner_team'], 'investigators')

    def test_unusable_reply_falls_back_to_the_builtin_bot(self):
        state = _state(bots={'p0'})
        _crime(state)
        request = _request(state, 'p5')
        deception._agent_apply(state, request, {'action': 'choose_location', 'tile_id': 'not-a-tile'})
        self.assertEqual(state['phase'], 'evidence')
        self.assertEqual(len(state['scenes']), 6)
        request = _request(state, 'p5')
        deception._agent_apply(state, request, {'action': 'place_marker', 'tile_id': 'wrong', 'option': 9})
        self.assertEqual(sum(tile['marker'] is not None for tile in state['scenes']), 1)

        state = _state(bots={'p3'})
        _discussion(state)
        request = _request(state, 'p5')
        self.assertEqual(deception._agent_apply(state, request, {'action': 'discuss', 'text': '   '}), [])
        self.assertEqual(_messages(state), [])
        # A handled decision is never offered again, so the room cannot loop.
        self.assertIsNone(_request(state, 'p5'))

    def test_stale_and_replayed_decisions_are_ignored(self):
        state = _state(bots={'p3'})
        _discussion(state)
        request = _request(state, 'p5')
        state['round'] = 2
        self.assertEqual(deception._agent_apply(state, request, {'action': 'discuss', 'text': 'late'}), [])
        self.assertEqual(_messages(state), [])

        state = _state(bots={'p3'})
        _discussion(state)
        request = _request(state, 'p5')
        self.assertTrue(deception._agent_apply(state, request, {'action': 'discuss', 'text': 'once'}))
        self.assertEqual(deception._agent_apply(state, request, {'action': 'discuss', 'text': 'twice'}), [])
        self.assertEqual([entry['text'] for entry in _messages(state)], ['once'])

    def test_builtin_bot_does_not_accuse_after_the_agent_decided(self):
        state = _state(bots={'p3'})
        _discussion(state)
        _act(state, 'p0', 'start_presentations')
        for pid in ('p1', 'p2'):
            _act(state, pid, 'end_presentation')
        state['round'] = 2
        with patch('game.deception_ai.choose_action', return_value=None) as chooser:
            Game.bot_move(state, 'p3')
            self.assertIn('accuse', chooser.call_args.args[0]['legal_actions'])
        self.assertFalse(deception._agent_owns_accusation(state, 'p3'))
        request = _request(state, 'p5')
        deception._agent_apply(state, request, {'action': 'pass'})
        self.assertTrue(deception._agent_owns_accusation(state, 'p3'))
        with patch('game.deception_ai.choose_action', return_value=None) as chooser:
            Game.bot_move(state, 'p3')
            self.assertNotIn('accuse', chooser.call_args.args[0]['legal_actions'])

    def test_fallback_produces_a_builtin_decision(self):
        roles = {role.name: role for role in Game.SERVER_HOOKS.agent_roles}
        state = _state(bots={'p0', 'p3'})
        _crime(state)
        request = _request(state, 'p5')
        output = roles['forensic'].fallback(state, request)
        self.assertEqual(output['action'], 'choose_location')
        self.assertTrue(deception._agent_apply(state, request, output))
        self.assertEqual(state['phase'], 'evidence')
        request = _request(state, 'p5')
        output = roles['forensic'].fallback(state, request)
        self.assertEqual(output['action'], 'place_marker')
        self.assertTrue(deception._agent_apply(state, request, output))
        self.assertEqual(sum(tile['marker'] is not None for tile in state['scenes']), 1)

        state = _state(bots={'p3'})
        _discussion(state)
        request = _request(state, 'p5')
        self.assertEqual(roles['investigator'].fallback(state, request), {'action': 'pass'})

    def test_reversal_orders_accomplice_talk_before_the_murderer_guess(self):
        state = _state(bots={'p1', 'p5'})
        _discussion(state)
        solution = state['solution']
        _act(state, 'p3', 'accuse', target_id=solution['player_id'],
             means_id=solution['means_id'], clue_id=solution['clue_id'])
        self.assertEqual(state['phase'], 'reversal')
        seen = []
        for _ in range(5):
            request = _request(state, 'p1')
            if request is None:
                break
            seen.append((request.context['scope'], request.context['seat']))
            output = ({'action': 'identify_witness', 'target_id': 'p2'}
                      if request.context['scope'] == 'witness'
                      else {'action': 'discuss', 'text': 'hint'})
            deception._agent_apply(state, request, output)
        self.assertEqual(seen, [('reversal', 'p1'), ('reversal', 'p5'), ('witness', 'p5')])
        self.assertTrue(state['game_over'])
        self.assertEqual((state['end_reason'], state['witness_guess']), ('witness_found', 'p2'))

    def test_start_guard_blocks_an_unconfigured_room_agent(self):
        class FakeRoom:
            agent_enabled = True
            agent_config = None

        guard = Game.SERVER_HOOKS.start_guard
        self.assertIsNotNone(guard(FakeRoom(), 'p5', {}, None))
        FakeRoom.agent_config = object()
        self.assertIsNone(guard(FakeRoom(), 'p5', {}, None))
        FakeRoom.agent_enabled = False
        FakeRoom.agent_config = None
        self.assertIsNone(guard(FakeRoom(), 'p5', {}, None))


class DeceptionAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    def _room(self, state):
        room = app.Room(
            room_id='deception-agent-room',
            game_type='deception',
            status='in_game',
            state_version=1,
            game_state=state,
            players=[
                app.Player(
                    player_id=player['player_id'],
                    name=player['name'],
                    seat=player['seat'],
                    socket_id=None if player['is_bot'] else 'sid-human',
                    connected=not player['is_bot'],
                    is_bot=player['is_bot'],
                )
                for player in _players(BOTS)
            ],
            agent_enabled=True,
            agent_config=AgentConfig.from_payload(
                {'url': 'https://api.example.com/v1', 'api_key': 'sk-test', 'model': 'demo'}),
            agent_sponsor_id='p5',
        )
        # The runner drops its result unless the room is still registered.
        app.ROOMS[room.room_id] = room
        self.addCleanup(app.ROOMS.pop, room.room_id, None)
        return room

    async def test_games_api_marks_deception_as_agent_capable(self):
        games = await app.api_list_games(compact=True)
        by_id = {item['game_id']: item for item in games['games']}
        self.assertTrue(by_id['deception']['supports_agent'])

    async def test_room_agent_chains_many_calls_and_hands_over_to_bots(self):
        state = _state(bots=BOTS)
        _crime(state)
        room = self._room(state)
        calls = []

        def fake_run_agent(_config, role, _rules, request, **_kwargs):
            context = request.context
            calls.append((role.name, context['scope'], context['seat']))
            if role.name == 'forensic':
                if context['scope'] == 'location':
                    return {'action': 'choose_location', 'tile_id': context['locations'][0]['id']}
                return {'action': 'place_marker', 'tile_id': context['pending_tile']['id'], 'option': 0}
            return {'action': 'discuss', 'text': '我怀疑 P2。', 'note': 'note'}

        real_bot_move = Game.bot_move

        def fast_bot_move(bot_state, bot_id):
            move = real_bot_move(bot_state, bot_id)
            if move:
                move.pop('delay_ms', None)
            return move

        hooks = Game.SERVER_HOOKS
        with patch.object(app, 'run_agent', side_effect=fake_run_agent), \
             patch.object(Game, 'bot_move', fast_bot_move), \
             patch.object(app, '_emit_game_state', new_callable=AsyncMock), \
             patch.object(app, '_emit_bot_progress', new_callable=AsyncMock), \
             patch.object(app, '_save_room_state'), \
             patch.object(app, '_maybe_run_automata', new_callable=AsyncMock), \
             patch.object(app, '_sync_game_over_status', new_callable=AsyncMock), \
             patch.object(app, '_schedule_game_timers'):
            for _ in range(40):
                for _ in range(20):
                    if app._room_agent_request(room, hooks) is None:
                        break
                    await app._maybe_run_agents(room)
                    await room.agent_task
                await app._maybe_run_bots(room)
                while room.bot_running:
                    await asyncio.sleep(0.01)
                if room.agent_task is not None and not room.agent_task.done():
                    await room.agent_task
                if state['phase'] == 'presentation' and state['current_turn'] == 'p5':
                    break

        # 1 location + 6 markers + 4 discussion turns + 4 presentations.
        self.assertEqual(len(calls), 15)
        self.assertEqual([name for name, _, _ in calls].count('forensic'), 7)
        self.assertEqual([scope for _, scope, _ in calls].count('discussion'), 4)
        self.assertEqual([scope for _, scope, _ in calls].count('presentation'), 4)
        self.assertEqual(state['phase'], 'presentation')
        self.assertEqual(state['current_turn'], 'p5')  # the human sponsor speaks last
        self.assertEqual(len(_messages(state)), 8)
        self.assertEqual([entry['player_id'] for entry in state['history'] if entry['type'] == 'presented'],
                         ['p1', 'p2', 'p3', 'p4'])
        self.assertEqual(sorted(room.agent_sessions), ['forensic', 'investigator', 'suspect'])
        self.assertEqual(len(room.agent_sessions['forensic'].decisions), 7)
        self.assertEqual(len(room.agent_sessions['investigator'].decisions), 6)
        self.assertEqual(len(room.agent_sessions['suspect'].decisions), 2)


if __name__ == '__main__':
    unittest.main()
