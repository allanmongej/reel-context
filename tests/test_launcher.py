"""Both commands must work outside the project directory."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(os.name == "posix", "The shell launchers target macOS/Linux.")
class LauncherTest(unittest.TestCase):
    def test_named_launcher_works_from_another_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            for name in ("clipkit-video", "reel-context"):
                with self.subTest(name=name):
                    launcher = Path(__file__).resolve().parents[1] / "bin" / name
                    result = subprocess.run(
                        [str(launcher), "--help"], cwd=directory, capture_output=True, text=True, check=False
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertIn(f"usage: {name}", result.stdout)
                    for command in ("transcribe", "inspect", "web"):
                        self.assertIn(command, result.stdout)
