import unittest
from unittest.mock import patch

import pandas as pd

import yahoo_finance


class YahooFinanceTests(unittest.TestCase):
    def test_fetches_daily_prices_with_original_and_adjusted_close(self):
        index = pd.DatetimeIndex(["2026-11-17"])
        frame = pd.DataFrame(
            {
                "Open": [100.0],
                "High": [105.0],
                "Low": [99.0],
                "Close": [103.0],
                "Adj Close": [101.0],
                "Volume": [1000],
            },
            index=index,
        )
        with patch.object(yahoo_finance.yf, "Ticker") as ticker:
            ticker.return_value.history.return_value = frame
            rows = yahoo_finance.fetch_prices("AAPL", period="5d")
        self.assertEqual(rows[0]["close"], 103.0)
        self.assertEqual(rows[0]["adjClose"], 101.0)
        self.assertEqual(rows[0]["date"], "2026-11-17")

    def test_rejects_invalid_ticker_before_provider_call(self):
        with patch.object(yahoo_finance.yf, "Ticker") as ticker:
            with self.assertRaises(ValueError):
                yahoo_finance.fetch_prices("https://example.com")
            ticker.assert_not_called()

    def test_returns_empty_when_market_has_no_rows(self):
        with patch.object(yahoo_finance.yf, "Ticker") as ticker:
            ticker.return_value.history.return_value = pd.DataFrame()
            self.assertEqual(yahoo_finance.fetch_prices("RELIANCE.NS", period="5d"), [])


if __name__ == "__main__":
    unittest.main()
