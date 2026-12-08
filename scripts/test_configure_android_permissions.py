import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from configure_android_permissions import ANDROID_MAX_SDK, ANDROID_NAME, configure


class AndroidPermissionTests(unittest.TestCase):
    def test_adds_permissions_and_optional_hardware_features_idempotently(self):
        with tempfile.TemporaryDirectory() as directory:
            manifest = Path(directory) / "AndroidManifest.xml"
            manifest.write_text(
                '<?xml version="1.0" encoding="utf-8"?>'
                '<manifest xmlns:android="http://schemas.android.com/apk/res/android">'
                '<application android:label="Dahab AI" />'
                '</manifest>',
                encoding="utf-8",
            )

            configure(manifest)
            first = manifest.read_text(encoding="utf-8")
            configure(manifest)
            second = manifest.read_text(encoding="utf-8")

            self.assertEqual(first, second)
            root = ET.parse(manifest).getroot()
            permissions = {
                item.get(ANDROID_NAME): item
                for item in root.findall("uses-permission")
            }
            for name in (
                "android.permission.INTERNET",
                "android.permission.ACCESS_NETWORK_STATE",
                "android.permission.CAMERA",
                "android.permission.RECORD_AUDIO",
                "android.permission.POST_NOTIFICATIONS",
                "android.permission.READ_MEDIA_IMAGES",
                "android.permission.READ_MEDIA_VIDEO",
                "android.permission.READ_MEDIA_AUDIO",
                "android.permission.READ_EXTERNAL_STORAGE",
            ):
                self.assertIn(name, permissions)
            self.assertEqual(
                permissions["android.permission.READ_EXTERNAL_STORAGE"].get(ANDROID_MAX_SDK),
                "32",
            )
            self.assertNotIn("android.permission.MANAGE_EXTERNAL_STORAGE", permissions)
            self.assertNotIn("android.permission.REQUEST_INSTALL_PACKAGES", permissions)
            self.assertEqual(len(root.findall("uses-feature")), 2)


if __name__ == "__main__":
    unittest.main()
