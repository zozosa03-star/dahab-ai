import base64
import json
import pathlib
import tempfile
import unittest

from import_dahab_project_bundle import import_bundle


class BundleImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.bundle = self.root / "bundle.json"
        self.target = self.root / "project"

    def tearDown(self):
        self.temp.cleanup()

    def write_bundle(self, **overrides):
        data = {"format": "dahab-ai-project", "version": 2, "files": [], "assets": []}
        data.update(overrides)
        self.bundle.write_text(json.dumps(data), encoding="utf-8")

    def test_imports_text_and_binary_files(self):
        raw = b"\x00\x01asset"
        self.write_bundle(
            files=[{"path": "lib/main.dart", "content": "void main() {}"}],
            assets=[{"path": "assets/icon.bin", "bytes": len(raw), "contentBase64": base64.b64encode(raw).decode()}],
        )
        self.assertEqual(import_bundle(self.bundle, self.target), (1, 1))
        self.assertEqual((self.target / "lib/main.dart").read_text(), "void main() {}")
        self.assertEqual((self.target / "assets/icon.bin").read_bytes(), raw)

    def test_supports_legacy_v1_text_bundle(self):
        self.write_bundle(version=1, files=[{"path": "README.md", "content": "hello"}])
        self.assertEqual(import_bundle(self.bundle, self.target), (1, 0))

    def test_rejects_path_traversal(self):
        self.write_bundle(files=[{"path": "../escape.txt", "content": "bad"}])
        with self.assertRaisesRegex(ValueError, "Unsafe project path"):
            import_bundle(self.bundle, self.target)

    def test_rejects_duplicate_paths(self):
        self.write_bundle(files=[{"path": "a.txt", "content": "1"}, {"path": "a.txt", "content": "2"}])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            import_bundle(self.bundle, self.target)

    def test_rejects_invalid_binary_base64(self):
        self.write_bundle(assets=[{"path": "a.bin", "bytes": 2, "contentBase64": "not-base64!"}])
        with self.assertRaisesRegex(ValueError, "Base64"):
            import_bundle(self.bundle, self.target)

    def test_rejects_mismatched_binary_size(self):
        self.write_bundle(assets=[{"path": "a.bin", "bytes": 10, "contentBase64": base64.b64encode(b"abc").decode()}])
        with self.assertRaisesRegex(ValueError, "size"):
            import_bundle(self.bundle, self.target)

    def test_validates_all_entries_before_writing_any_file(self):
        self.write_bundle(
            files=[{"path": "safe.txt", "content": "should not persist"}],
            assets=[{"path": "bad.bin", "bytes": 5, "contentBase64": base64.b64encode(b"bad").decode()}],
        )
        with self.assertRaisesRegex(ValueError, "size"):
            import_bundle(self.bundle, self.target)
        self.assertFalse((self.target / "safe.txt").exists())

    def test_rejects_symlink_escape_before_writing_outside_target(self):
        self.target.mkdir()
        outside = self.root / "outside"
        outside.mkdir()
        (self.target / "linked").symlink_to(outside, target_is_directory=True)
        self.write_bundle(files=[{"path": "linked/escape.txt", "content": "bad"}])
        with self.assertRaisesRegex(ValueError, "escapes"):
            import_bundle(self.bundle, self.target)
        self.assertFalse((outside / "escape.txt").exists())


if __name__ == "__main__":
    unittest.main()
