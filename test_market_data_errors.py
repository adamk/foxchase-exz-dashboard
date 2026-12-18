from io import BytesIO
from unittest import TestCase, mock
from urllib.error import HTTPError

import zwap_client


class MarketDataErrors(TestCase):
    @mock.patch.dict("os.environ", APCA_API_KEY_ID="test", APCA_API_SECRET_KEY="test")
    def test_error_messages_exclude_provider_details(self):
        for code, hint in [(401, "credentials"), (403, "feed permissions"),
                           (429, "Request limit"), (500, "provider status")]:
            with self.subTest(code=code):
                error = HTTPError("https://example.invalid", code, "private reason",
                                  {}, BytesIO(b"private response"))
                with mock.patch.object(zwap_client, "urlopen", side_effect=error):
                    with self.assertRaises(RuntimeError) as result:
                        zwap_client._get("/bars", {})
                message = str(result.exception)
                self.assertIn(f"HTTP {code}", message)
                self.assertIn(hint, message)
                self.assertNotIn("private", message)
