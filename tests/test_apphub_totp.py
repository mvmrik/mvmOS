"""Verify Apps Hub sign-in and enrolment against an isolated profile database."""
import base64
import hashlib
import hmac
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import app_isolation, auth, apphub, notifications


class AppHubTotpTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(apphub, "_DB_PATH", str(Path(directory) / "hub.db")))
        self.now = 1800000000
        clock = SimpleNamespace(time=lambda: self.now)
        self.enterContext(patch.object(apphub, "time", clock))
        self.enterContext(patch.object(auth, "time", clock))
        apphub._init_db()
        apphub._init_db()  # Startup can safely run the migration again.
        with apphub._db() as conn:
            conn.executemany(
                "INSERT INTO public_users(id,username,display_name,password_hash,created_at) VALUES(?,?,?,?,?)",
                [(name, name, name, apphub._hash_pw("example password"), "") for name in ("alice", "bob")],
            )
        app = FastAPI()
        app.include_router(apphub.router)
        self.client = self.enterContext(TestClient(app))
        self.password = "example password"
        self.token = self.login().json()["token"]

    def login(self, username="alice"):
        return self.client.post("/api/pub/apphub/login", json={"username": username, "password": self.password})

    def change(self, action, body=None, token=None):
        return self.client.post(f"/api/pub/apphub/me/totp/{action}",
                                headers={"X-Pub-Token": token or self.token}, json=body)

    def verify(self, challenge, code):
        return self.client.post("/api/pub/apphub/login/totp", json={"pending_token": challenge, "code": code})

    def code(self, secret):
        digest = hmac.new(base64.b32decode(secret), (self.now // 30).to_bytes(8, "big"), hashlib.sha1).digest()
        offset = digest[-1] & 15
        number = int.from_bytes(digest[offset:offset + 4], "big") & 0x7fffffff
        return f"{number % 1_000_000:06d}"

    def activate(self):
        setup = self.change("setup")
        self.assertEqual(setup.headers["cache-control"], "no-store")
        secret = setup.json()["secret"]
        response = self.change("confirm", {"password": self.password, "code": self.code(secret)})
        self.assertEqual(response.json(), {"enabled": True})
        self.now += 30
        return secret

    def test_setup_is_bound_to_session_and_requires_password_and_code(self):
        self.assertEqual(self.client.post("/api/pub/apphub/me/totp/setup").status_code, 401)
        secret = self.change("setup").json()["secret"]
        self.assertEqual(self.login().status_code, 200, "Starting setup must leave 2FA off")
        other_token = self.login("bob").json()["token"]
        body = {"password": self.password, "code": self.code(secret)}
        self.assertEqual(self.change("confirm", body, other_token).json()["detail"], "totp_setup_expired")
        self.assertEqual(self.change("confirm", {**body, "password": "wrong"}).status_code, 401)
        self.assertEqual(self.change("confirm", {**body, "code": "invalid"}).status_code, 401)
        self.now += 601
        body["code"] = self.code(secret)
        self.assertEqual(self.change("confirm", body).json()["detail"], "totp_setup_expired")

    def test_activation_revokes_other_sessions_and_verification_is_single_use(self):
        old_token = self.login().json()["token"]
        secret = self.activate()
        self.assertIsNone(apphub.get_pub_session(old_token))
        self.assertIsNotNone(apphub.get_pub_session(self.token))
        self.assertEqual(self.login("bob").status_code, 200)
        first = self.login()
        second = self.login()
        self.assertEqual(first.status_code, 202)
        self.assertNotIn("set-cookie", first.headers)
        self.assertNotIn("token", first.json())
        self.assertIsNone(apphub.get_pub_session(first.json()["pending_token"]))
        challenges = [r.json()["pending_token"] for r in (first, second)]
        with ThreadPoolExecutor(2) as executor:
            responses = list(executor.map(lambda challenge: self.verify(challenge, self.code(secret)), challenges))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 401])
        winner = next(i for i, response in enumerate(responses) if response.status_code == 200)
        self.assertTrue(apphub.get_pub_session(responses[winner].json()["token"]))
        self.assertEqual(self.verify(challenges[winner], self.code(secret)).json()["detail"], "totp_expired")

    def test_failure_limit_spans_challenges_and_disabling_requires_fresh_code(self):
        secret = self.activate()
        challenge = self.login().json()["pending_token"]
        for _ in range(5):
            self.assertEqual(self.verify(challenge, "invalid").status_code, 401)
        next_challenge = self.login().json()["pending_token"]
        self.assertEqual(self.verify(next_challenge, self.code(secret)).status_code, 429)
        self.now += 301
        self.assertEqual(self.verify(next_challenge, self.code(secret)).json()["detail"], "totp_expired")
        body = {"password": self.password, "code": self.code(secret)}
        self.assertEqual(self.change("disable", {**body, "password": "wrong"}).status_code, 401)
        self.assertEqual(self.change("disable", {**body, "code": "invalid"}).status_code, 401)
        outstanding = self.login().json()["pending_token"]
        self.assertEqual(self.change("disable", body).json(), {"enabled": False})
        self.assertEqual(self.verify(outstanding, self.code(secret)).json()["detail"], "totp_expired")
        self.assertEqual(self.login().status_code, 200)

    def test_device_login_redeems_once_and_requires_the_poll_credential(self):
        response = self.client.post("/api/pub/apphub/login/device")
        self.assertEqual(response.headers["cache-control"], "no-store")
        device = response.json()
        self.assertRegex(device["code"], r"^[0-9]{6}$")
        payload = {"poll_token": device["poll_token"]}
        poll = "/api/pub/apphub/login/device/poll"
        approve = "/api/pub/apphub/me/device-login"
        self.assertEqual(self.client.post(poll, json=payload).status_code, 202)
        self.assertEqual(self.client.post(approve, json={"code": device["code"]}).status_code, 401)
        self.assertEqual(self.client.post(
            approve, json={"code": device["code"]}, headers={"X-Pub-Token": self.token}
        ).json(), {"approved": True})
        self.assertEqual(self.client.post(poll, json={"poll_token": "0"*43}).status_code, 404)
        with ThreadPoolExecutor(2) as executor:
            responses = list(executor.map(lambda _: self.client.post(poll, json=payload), range(2)))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 404])
        self.assertEqual(next(r for r in responses if r.status_code == 200).json()["user"]["id"], "alice")

    def test_device_login_checks_verification_and_expiry(self):
        secret = self.activate()
        legacy_token = apphub.issue_pub_token("alice")
        headers = {"X-Pub-Token": legacy_token}
        device = self.client.post("/api/pub/apphub/login/device").json()
        approve = "/api/pub/apphub/me/device-login"
        data = {"code": device["code"]}
        self.assertEqual(self.client.post(approve, json=data, headers=headers).status_code, 202)
        self.assertEqual(self.client.post(approve, json={**data, "totp": self.code(secret)}, headers=headers)
                         .json(), {"approved": True})
        finish = self.client.post("/api/pub/apphub/login/device/poll", json={"poll_token": device["poll_token"]})
        self.assertEqual(finish.status_code, 200)
        with apphub._db() as conn:
            self.assertTrue(apphub._totp_session_user(conn, finish.json()["token"])["totp_verified"])
        expiring = self.client.post("/api/pub/apphub/login/device").json()
        self.now += expiring["expires_in"]
        self.assertEqual(self.client.post(approve, json={"code": expiring["code"]}, headers=headers).status_code, 404)

    def test_device_login_cancels_or_expires_with_the_approving_session(self):
        create = "/api/pub/apphub/login/device"
        approve = "/api/pub/apphub/me/device-login"
        headers = {"X-Pub-Token": self.token}
        cancelled = self.client.post(create).json()
        self.client.post(create + "/cancel", json={"poll_token": cancelled["poll_token"]})
        self.assertEqual(self.client.post(approve, json={"code": cancelled["code"]}, headers=headers).status_code, 404)
        pending = self.client.post(create).json()
        self.client.post(approve, json={"code": pending["code"]}, headers=headers)
        apphub.revoke_token(self.token)
        self.assertEqual(self.client.post(create + "/poll", json={"poll_token": pending["poll_token"]}).status_code, 404)

    def test_device_login_does_not_send_notifications(self):
        notice = self.enterContext(patch.object(notifications, "notify"))
        device = self.client.post("/api/pub/apphub/login/device").json()
        bob = self.login("bob").json()["token"]
        approved = self.client.post("/api/pub/apphub/me/device-login", json={"code": device["code"]},
                                    headers={"X-Pub-Token": bob})
        self.assertEqual(approved.status_code, 200)
        login = self.client.post("/api/pub/apphub/login/device/poll", json={"poll_token": device["poll_token"]})
        self.assertEqual(login.json()["user"]["id"], "bob")
        notice.assert_not_called()
        self.assertEqual(self.client.post("/api/pub/apphub/login/device/notify", json={}).status_code, 404)
