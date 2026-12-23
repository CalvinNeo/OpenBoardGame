"""Unit tests for the game-agnostic agent runtime (game/agent_runtime.py)."""

import base64
import io
import json
import os
import unittest
import urllib.error
from tempfile import TemporaryDirectory
from unittest.mock import patch

from game import agent_runtime as runtime
from game.agent_runtime import (
    AgentConfig,
    AgentError,
    AgentImage,
    AgentRequest,
    AgentRole,
    AgentSession,
    encode_image_file,
    call_chat_completion,
    copy_session_dir,
    load_session_files,
    parse_output,
    remove_workspace,
    run_agent,
    save_session_files,
)


def _config(**overrides):
    payload = {
        "url": "https://api.example.com/v1",
        "api_key": "sk-secret-value",
        "model": "demo-model",
        "effort": "medium",
        "allowed_models": ["demo-model", "other-model"],
    }
    payload.update(overrides)
    return AgentConfig.from_payload(payload)


class _FakeResponse:
    def __init__(self, payload):
        self._raw = json.dumps(payload).encode("utf-8")

    def read(self, limit=None):
        return self._raw if limit is None else self._raw[:limit]

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class AgentConfigTests(unittest.TestCase):
    def test_valid_payload_is_normalised(self):
        config = _config(url="https://api.example.com/v1/", effort="HIGH")
        self.assertEqual(config.url, "https://api.example.com/v1")
        self.assertEqual(config.effort, "high")
        self.assertEqual(config.allowed_models, ("demo-model", "other-model"))

    def test_allowed_models_accepts_comma_separated_text(self):
        config = _config(allowed_models=" demo-model , other-model ")
        self.assertEqual(config.allowed_models, ("demo-model", "other-model"))

    def test_missing_fields_are_rejected(self):
        for missing in ("url", "api_key", "model"):
            payload = {"url": "https://x.test", "api_key": "k", "model": "m"}
            payload.pop(missing)
            with self.subTest(missing=missing), self.assertRaises(AgentError):
                AgentConfig.from_payload(payload)

    def test_plain_http_is_allowed_only_for_localhost(self):
        with self.assertRaises(AgentError):
            _config(url="http://api.example.com/v1")
        self.assertEqual(_config(url="http://localhost:11434/v1").url, "http://localhost:11434/v1")

    def test_invalid_effort_and_model_allowlist_are_rejected(self):
        with self.assertRaises(AgentError):
            _config(effort="extreme")
        with self.assertRaises(AgentError) as ctx:
            _config(model="not-allowed")
        self.assertEqual(ctx.exception.kind, "not_allowed")


class ChatCompletionTests(unittest.TestCase):
    def test_successful_reply_returns_message_content(self):
        reply = {"choices": [{"message": {"content": "hello"}}]}
        with patch.object(runtime.urllib.request, "urlopen", return_value=_FakeResponse(reply)) as urlopen:
            self.assertEqual(call_chat_completion(_config(), [{"role": "user", "content": "hi"}]), "hello")
        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.example.com/v1/chat/completions")
        self.assertEqual(request.get_header("Authorization"), "Bearer sk-secret-value")
        body = json.loads(request.data.decode("utf-8"))
        self.assertEqual(body["reasoning_effort"], "medium")
        self.assertEqual(body["model"], "demo-model")

    def test_http_errors_are_classified_and_redacted(self):
        cases = {
            401: ("auth", False),
            403: ("auth", False),
            429: ("rate_limit", True),
            500: ("server", True),
            400: ("bad_request", False),
        }
        for status, (kind, retryable) in cases.items():
            raw = json.dumps({"error": {"message": "boom sk-secret-value"}}).encode("utf-8")
            error = urllib.error.HTTPError(
                "https://api.example.com/v1/chat/completions", status, "err", {}, io.BytesIO(raw))
            with self.subTest(status=status), \
                    patch.object(runtime.urllib.request, "urlopen", side_effect=error):
                with self.assertRaises(AgentError) as ctx:
                    call_chat_completion(_config(), [])
            self.assertEqual(ctx.exception.kind, kind)
            self.assertEqual(ctx.exception.retryable, retryable)
            self.assertNotIn("sk-secret-value", ctx.exception.message)
            self.assertIn("***", ctx.exception.message)

    def test_transport_failures_are_retryable(self):
        timeout = urllib.error.URLError(TimeoutError("timed out"))
        with patch.object(runtime.urllib.request, "urlopen", side_effect=timeout):
            with self.assertRaises(AgentError) as ctx:
                call_chat_completion(_config(), [])
        self.assertEqual(ctx.exception.kind, "timeout")
        self.assertTrue(ctx.exception.retryable)

        with patch.object(runtime.urllib.request, "urlopen", side_effect=urllib.error.URLError("refused")):
            with self.assertRaises(AgentError) as ctx:
                call_chat_completion(_config(), [])
        self.assertEqual(ctx.exception.kind, "network")

    def test_malformed_reply_is_retryable_invalid_output(self):
        with patch.object(runtime.urllib.request, "urlopen", return_value=_FakeResponse({"nope": 1})):
            with self.assertRaises(AgentError) as ctx:
                call_chat_completion(_config(), [])
        self.assertEqual(ctx.exception.kind, "invalid_output")
        self.assertTrue(ctx.exception.retryable)


class OutputParsingTests(unittest.TestCase):
    def test_text_role_returns_plain_text(self):
        role = AgentRole(name="host", responsibility="Host the game")
        self.assertEqual(parse_output(role, "  Welcome!  "), "Welcome!")
        with self.assertRaises(AgentError):
            parse_output(role, "   ")

    def test_structured_role_validates_against_schema(self):
        role = AgentRole(
            name="judge", responsibility="Judge", output="structured",
            schema={"type": "object", "properties": {"winner": {"type": "string"}},
                    "required": ["winner"], "additionalProperties": False},
        )
        self.assertEqual(parse_output(role, 'noise {"winner": "p0"} trailing'), {"winner": "p0"})
        with self.assertRaises(AgentError) as ctx:
            parse_output(role, '{"winner": 3}')
        self.assertEqual(ctx.exception.kind, "invalid_output")
        self.assertTrue(ctx.exception.retryable)
        with self.assertRaises(AgentError):
            parse_output(role, "not json at all")

    def test_role_declarations_are_validated(self):
        schema = {"type": "object"}
        with self.assertRaises(ValueError):
            AgentRole(name="../escape", responsibility="x")
        with self.assertRaises(ValueError):
            AgentRole(name="judge", responsibility="x", output="structured")
        with self.assertRaises(ValueError):
            AgentRole(name="judge", responsibility="x", output="binary", schema=schema)
        with self.assertRaises(ValueError):
            AgentRole(name="judge", responsibility="x", max_retries=-1)
        with self.assertRaises(ValueError):
            AgentRole(name="judge", responsibility="  ")

    def test_request_requires_role_and_key(self):
        with self.assertRaises(ValueError):
            AgentRequest(role="judge", key="")
        with self.assertRaises(ValueError):
            AgentRequest(role="bad role", key="k")


class RunAgentTests(unittest.TestCase):
    def setUp(self):
        self.role = AgentRole(
            name="judge", responsibility="Judge", output="structured",
            schema={"type": "object", "required": ["winner"]}, max_retries=2,
        )
        self.request = AgentRequest(role="judge", key="judge:1", round=1, prompt="Judge")

    def test_invalid_replies_are_retried_then_succeed(self):
        replies = ["not json", '{"winner": "p0"}']
        with patch.object(runtime, "call_chat_completion", side_effect=replies) as call:
            output = run_agent(_config(), self.role, "rules", self.request)
        self.assertEqual(output, {"winner": "p0"})
        self.assertEqual(call.call_count, 2)

    def test_retries_are_bounded(self):
        with patch.object(runtime, "call_chat_completion", return_value="not json") as call:
            with self.assertRaises(AgentError):
                run_agent(_config(), self.role, "rules", self.request)
        self.assertEqual(call.call_count, 3)

    def test_non_retryable_errors_fail_immediately(self):
        error = AgentError("auth", "bad key", retryable=False)
        with patch.object(runtime, "call_chat_completion", side_effect=error) as call:
            with self.assertRaises(AgentError):
                run_agent(_config(), self.role, "rules", self.request)
        self.assertEqual(call.call_count, 1)

    def test_model_outside_allowlist_is_refused_before_calling(self):
        config = AgentConfig(url="https://x.test/v1", api_key="k", model="m",
                             allowed_models=("other",))
        with patch.object(runtime, "call_chat_completion") as call:
            with self.assertRaises(AgentError) as ctx:
                run_agent(config, self.role, "rules", self.request)
        self.assertEqual(ctx.exception.kind, "not_allowed")
        call.assert_not_called()

    def test_messages_carry_rules_role_round_and_restore_note(self):
        role = AgentRole(name="host", responsibility="Be the host")
        request = AgentRequest(role="host", key="k", round=3, prompt="Go",
                               context={"public": [1, 2]})
        messages = runtime.build_messages(role, "RULES", request, restore_note="RESTORED")
        system, user = messages[0]["content"], messages[1]["content"]
        self.assertIn("RULES", system)
        self.assertIn("Be the host", system)
        self.assertIn("plain text", system)
        self.assertIn("Round: 3", user)
        self.assertIn("Go", user)
        self.assertIn('"public": [1, 2]', user)
        self.assertIn("RESTORED", user)


class BlockedRequestTests(unittest.TestCase):
    def test_blocked_requests_are_validated(self):
        request = AgentRequest(
            role="judge", key="judge:1",
            blocked={"kind": "sponsor_gate", "message": "no"},
        )
        self.assertEqual(request.blocked, {"kind": "sponsor_gate", "message": "no"})
        self.assertIsNone(AgentRequest(role="judge", key="judge:1").blocked)
        for bad in ({"kind": "x"}, {"message": "y"}, {"kind": "x", "message": " "}, "no"):
            with self.subTest(blocked=bad):
                with self.assertRaises(ValueError):
                    AgentRequest(role="judge", key="judge:1", blocked=bad)


class SessionFileTests(unittest.TestCase):
    def test_sessions_round_trip_and_never_store_credentials(self):
        with TemporaryDirectory() as data_dir:
            session = AgentSession(role="judge")
            session.record("judge:1", 1, {"winner": "p0"})
            save_session_files(data_dir, "room1", {"judge": session})
            path = os.path.join(data_dir, "room1", "agent_sessions", "judge.json")
            self.assertTrue(os.path.isfile(path))
            with open(path, "r", encoding="utf-8") as handle:
                self.assertNotIn("sk-", handle.read())
            loaded = load_session_files(data_dir, "room1")
            self.assertEqual(set(loaded), {"judge"})
            self.assertEqual(loaded["judge"].decisions, {"judge:1": {"winner": "p0"}})
            self.assertEqual(loaded["judge"].transcript[0]["key"], "judge:1")

    def test_forget_drops_the_decision_but_keeps_the_transcript(self):
        session = AgentSession(role="judge")
        session.record("judge:1", 1, {"winner": "p0"})
        session.record("judge:2", 2, {"winner": "p1"})
        session.forget("judge:2")
        self.assertEqual(session.decisions, {"judge:1": {"winner": "p0"}})
        self.assertEqual([entry["key"] for entry in session.transcript], ["judge:1", "judge:2"])
        session.forget("judge:missing")
        self.assertEqual(session.decisions, {"judge:1": {"winner": "p0"}})

    def test_copy_moves_sessions_to_the_restored_room(self):
        with TemporaryDirectory() as data_dir:
            session = AgentSession(role="judge")
            session.record("judge:2", 2, {"winner": "p1"})
            save_session_files(data_dir, "old", {"judge": session})
            self.assertTrue(copy_session_dir(data_dir, "old", "new"))
            self.assertEqual(load_session_files(data_dir, "new")["judge"].decisions,
                             {"judge:2": {"winner": "p1"}})
            # The saved source is kept: it is auto-save content.
            self.assertIn("judge", load_session_files(data_dir, "old"))

    def test_unsafe_room_ids_are_refused(self):
        with TemporaryDirectory() as data_dir:
            session = AgentSession(role="judge")
            save_session_files(data_dir, "../escape", {"judge": session})
            self.assertFalse(os.path.exists(os.path.join(data_dir, "..", "escape")))
            self.assertFalse(copy_session_dir(data_dir, "../escape", "new"))
            self.assertEqual(load_session_files(data_dir, "../escape"), {})

    def test_unknown_session_versions_are_ignored(self):
        with TemporaryDirectory() as data_dir:
            target = os.path.join(data_dir, "room1", "agent_sessions")
            os.makedirs(target)
            with open(os.path.join(target, "judge.json"), "w", encoding="utf-8") as handle:
                json.dump({"version": 999, "role": "judge", "decisions": {}}, handle)
            with open(os.path.join(target, "not json.json"), "w", encoding="utf-8") as handle:
                handle.write("{")
            self.assertEqual(load_session_files(data_dir, "room1"), {})


class WorkspaceTests(unittest.TestCase):
    def test_workspace_removal_only_touches_its_room_folder(self):
        with TemporaryDirectory() as root:
            with patch.object(runtime, "AGENT_WORKSPACE_ROOT", root):
                path = runtime.ensure_workspace("room1")
                self.assertIsNotNone(path)
                with open(os.path.join(root, "keep.txt"), "w", encoding="utf-8") as handle:
                    handle.write("other local data")
                remove_workspace("room1")
                self.assertFalse(os.path.exists(os.path.join(root, "room1")))
                self.assertTrue(os.path.exists(os.path.join(root, "keep.txt")))
                # Unsafe ids must not escape the workspace root.
                remove_workspace("../room1")
                self.assertTrue(os.path.exists(os.path.join(root, "keep.txt")))


class ImageInputTests(unittest.TestCase):
    def _image(self, label="hand card 1"):
        return AgentImage(label=label, data_url="data:image/jpeg;base64,AAAA")

    def test_image_urls_are_validated(self):
        self.assertEqual(self._image("  hand card 1 ").label, "hand card 1")
        self.assertEqual(
            AgentImage(label="p", data_url="https://example.com/p.jpg").data_url,
            "https://example.com/p.jpg",
        )
        for bad in ("http://example.com/p.jpg", "file:///etc/passwd", "javascript:alert(1)", ""):
            with self.subTest(url=bad), self.assertRaises(ValueError):
                AgentImage(label="p", data_url=bad)
        with self.assertRaises(ValueError):
            AgentImage(label="p", data_url="data:image/jpeg;base64," + "A" * runtime._MAX_IMAGE_URL)

    def test_request_normalises_and_caps_images(self):
        request = AgentRequest(role="judge", key="k", images=[self._image()])
        self.assertIsInstance(request.images, tuple)
        self.assertEqual(request.images, (self._image(),))
        with self.assertRaises(ValueError):
            AgentRequest(role="judge", key="k",
                         images=[self._image()] * (runtime._MAX_IMAGES + 1))
        with self.assertRaises(TypeError):
            AgentRequest(role="judge", key="k",
                         images=[{"label": "p", "data_url": "data:image/png;base64,AA"}])

    def test_messages_stay_text_only_without_images(self):
        role = AgentRole(name="host", responsibility="Be the host")
        request = AgentRequest(role="host", key="k", round=1, prompt="Go", context={"a": 1})
        messages = runtime.build_messages(role, "RULES", request)
        self.assertIsInstance(messages[1]["content"], str)
        self.assertIn("Go", messages[1]["content"])

    def test_messages_carry_image_parts_in_order_with_labels(self):
        role = AgentRole(name="host", responsibility="Be the host")
        request = AgentRequest(
            role="host", key="k", round=2, prompt="Pick one", context={"cards": [1, 2]},
            images=[self._image("hand card 1"),
                    AgentImage(label="pool card 1", data_url="https://example.com/p.jpg")],
        )
        content = runtime.build_messages(role, "RULES", request, restore_note="RESTORED")[1]["content"]
        self.assertIsInstance(content, list)
        self.assertEqual(content[0]["type"], "text")
        self.assertIn("Pick one", content[0]["text"])
        self.assertIn('"cards": [1, 2]', content[0]["text"])
        self.assertIn("RESTORED", content[0]["text"])
        tail = [
            (part["type"], part["text"] if part["type"] == "text" else part["image_url"]["url"])
            for part in content[1:]
        ]
        self.assertEqual(tail, [
            ("text", "Images follow, in order. Each image is preceded by a line naming it; "
                     "refer to the images by those names."),
            ("text", "[image 1] hand card 1"),
            ("image_url", "data:image/jpeg;base64,AAAA"),
            ("text", "[image 2] pool card 1"),
            ("image_url", "https://example.com/p.jpg"),
        ])

    def test_chat_completion_posts_multimodal_content_unchanged(self):
        role = AgentRole(name="host", responsibility="Be the host")
        request = AgentRequest(role="host", key="k", prompt="Pick", images=[self._image()])
        messages = runtime.build_messages(role, "RULES", request)
        reply = {"choices": [{"message": {"content": "picked"}}]}
        with patch.object(runtime.urllib.request, "urlopen", return_value=_FakeResponse(reply)) as urlopen:
            self.assertEqual(call_chat_completion(_config(), messages), "picked")
        body = json.loads(urlopen.call_args.args[0].data.decode("utf-8"))
        sent = body["messages"][1]["content"]
        self.assertIsInstance(sent, list)
        self.assertEqual(
            [part["image_url"]["url"] for part in sent if part["type"] == "image_url"],
            ["data:image/jpeg;base64,AAAA"],
        )

    def test_list_content_replies_are_joined(self):
        reply = {"choices": [{"message": {"content": [
            {"type": "text", "text": "part one "},
            {"type": "text", "text": "part two"},
        ]}}]}
        with patch.object(runtime.urllib.request, "urlopen", return_value=_FakeResponse(reply)):
            self.assertEqual(call_chat_completion(_config(), []), "part one part two")

    def test_sessions_never_store_request_images(self):
        session = AgentSession(role="host")
        session.record("k", 1, {"card": 1})
        payload = json.dumps(session.to_payload())
        self.assertNotIn("data:image", payload)


class EncodeImageFileTests(unittest.TestCase):
    def test_returns_a_small_jpeg_data_url_and_caches_it(self):
        from PIL import Image

        with TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "card.png")
            Image.new("RGBA", (1200, 900), (200, 30, 30, 255)).save(path)
            url = encode_image_file(path, max_edge=128)
            self.assertTrue(url.startswith("data:image/jpeg;base64,"))
            raw = base64.b64decode(url.split(",", 1)[1])
            with Image.open(io.BytesIO(raw)) as out:
                self.assertEqual(out.format, "JPEG")
                self.assertEqual(out.mode, "RGB")
                self.assertLessEqual(max(out.size), 128)
            self.assertEqual(encode_image_file(path, max_edge=128), url)

    def test_unreadable_files_return_none(self):
        with TemporaryDirectory() as tmp:
            empty = os.path.join(tmp, "empty.jpg")
            open(empty, "wb").close()
            text = os.path.join(tmp, "note.jpg")
            with open(text, "w", encoding="utf-8") as handle:
                handle.write("not an image")
            self.assertIsNone(encode_image_file(empty))
            self.assertIsNone(encode_image_file(text))
            self.assertIsNone(encode_image_file(os.path.join(tmp, "missing.jpg")))


if __name__ == "__main__":
    unittest.main()
