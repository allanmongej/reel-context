"""Integration proof with real FFmpeg frames, the HTTP boundary and a portable ZIP."""

import json
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from clipkit_video.studio import Studio, valid_url
from clipkit_video.visual import ffmpeg_run


class StudioTest(unittest.TestCase):
    def test_individual_public_links_only(self):
        for link in [
            "https://youtu.be/abcd",
            "https://www.instagram.com/reel/abcd/",
            "https://x.com/x/status/123",
            "https://www.tiktok.com/@me/video/123",
        ]:
            self.assertTrue(valid_url(link), link)
        for link in [
            "file:///etc/passwd",
            "https://youtube.com@localhost/watch?v=x",
            "https://fakeinstagram.com/reel/123",
            "http://127.0.0.1",
            "https://www.youtube.com/playlist?list=1",
            "https://x.com/",
            "/etc/passwd",
        ]:
            self.assertFalse(valid_url(link), link)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.server = Studio(0, self.root)
        self.addCleanup(self.server.server_close)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.host = f"127.0.0.1:{self.server.server_port}"

    def request(self, path, data=None, **headers):
        client = HTTPConnection(self.host, timeout=20)
        self.addCleanup(client.close)
        headers.setdefault("Origin", f"http://{self.host}")
        client.request("POST" if data is not None else "GET", path, data, headers)
        response = client.getresponse()
        return response.status, response.read()

    def test_reject_cross_site_local_path_and_invalid_media(self):
        self.assertEqual(self.request("/", Host="other.site")[0], 403)
        self.assertEqual(self.request("/upload", b"bad", Origin="https://example.org")[0], 403)
        self.assertEqual(self.request("/url", b"/etc/hosts")[0], 400)
        self.assertEqual(self.request("/upload", b"#EXTM3U\nfile:///etc/hosts")[0], 400)
        self.assertEqual(self.request("/../pyproject.toml")[0], 404)

    def test_open_without_preparing_sample(self):
        self.assertEqual(self.request("/current"), (200, b"null"))
        self.assertIsNone(self.server.sample)
        self.assertTrue(self.request("/preview.jpg")[1].startswith(b"\xff\xd8"))
        self.assertTrue(self.request("/manrope.woff2")[1].startswith(b"wOF2"))
        self.assertEqual(json.loads(self.request("/session")[1])["id"], "sample")
        self.assertEqual(self.request("/current"), (200, b"null"))

    def test_upload_scrub_export_and_clear(self):
        path = self.root / "fixture.mp4"
        ffmpeg_run(
            [
                "-f",
                "lavfi",
                "-i",
                "color=red:s=160x90:r=24:d=2",
                "-f",
                "lavfi",
                "-i",
                "color=blue:s=160x90:r=24:d=2",
                "-filter_complex",
                "[0:v][1:v]concat=n=2:v=1:a=0,fade=t=out:st=3:d=0.8",
                "-c:v",
                "libx264",
                str(path),
            ]
        )
        status, body = self.request("/upload", path.read_bytes(), **{"X-Filename": "clip.mp4"})
        self.assertEqual(status, 200, body[:200])
        result = json.loads(body)
        self.assertEqual(json.loads(self.request("/current")[1]), result)
        self.assertNotIn(str(self.root), body.decode())
        self.assertEqual(result["transcription"]["status"], "no_audio")
        self.assertTrue(any(e["kind"] == "cut" and abs(e["time"] - 2) < 0.15 for e in result["events"]))
        self.assertIn("fade-out", [e["kind"] for e in result["events"]])
        base = "/media/" + result["id"] + "/"
        self.assertEqual(self.request(base + "video.mp4", Range="bytes=0-1"), (206, b"\0\0"))
        self.assertEqual(self.request(base + "../../fixture.mp4")[0], 404)
        self.assertEqual(self.request(base + "context.zip?start=3&end=1")[0], 400)
        status, data = self.request(base + "context.zip?start=1&end=2.5")
        self.assertEqual(status, 200)
        with ZipFile(BytesIO(data)) as archive:
            self.assertIn("context.md", archive.namelist())
            self.assertNotIn("video.mp4", archive.namelist())
            context = json.loads(archive.read("context.json"))
            self.assertTrue(context["frames"])
            for frame in context["frames"]:
                self.assertTrue(1 <= frame["time"] <= 2.5)
                self.assertTrue(archive.read(frame["path"]).startswith(b"\xff\xd8"))
        self.assertEqual(self.request("/clear", b"")[0], 200)
        self.assertEqual(self.request(base + "video.mp4")[0], 404)
        self.assertEqual(self.request("/current"), (200, b"null"))

    def test_technique_evidence_and_portable_text(self):
        from clipkit_video.export import package
        from clipkit_video.techniques import detect

        path = self.root / "flash.mp4"
        ffmpeg_run(
            [
                "-f",
                "lavfi",
                "-i",
                "color=gray:s=160x90:r=24:d=3",
                "-vf",
                "fade=in:st=0:d=1,drawbox=color=white:t=fill:enable='between(t,2,2.12)'",
                "-c:v",
                "libx264",
                str(path),
            ]
        )
        effects = detect(path)
        self.assertEqual([e["kind"] for e in effects], ["fade-in", "flash"])
        result = {
            "duration_seconds": 3,
            "width": 160,
            "height": 90,
            "fps": 24,
            "events": effects,
            "frames": [{"time": 1, "path": "example.jpg"}],
            "source": {"title": "![external](https://example.org)"},
            "transcription": {
                "status": "completed",
                "segments": [
                    {"start": 0, "end": 0.9, "text": "excluded"},
                    {"start": 1, "end": 2, "text": "<img src=foo>"},
                ],
            },
        }
        (self.root / "example.jpg").write_bytes(b"jpeg")
        with ZipFile(BytesIO(package(self.root, result, 1, 2))) as archive:
            md = archive.read("context.md").decode()
            self.assertNotIn("excluded", md)
            self.assertNotIn("<img", md)
            self.assertNotIn("![external]", md)
            self.assertEqual(json.loads(archive.read("context.json"))["segments"][0]["text"], "<img src=foo>")
