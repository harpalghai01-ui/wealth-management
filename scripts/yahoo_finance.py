import json
import logging
import math
import os
import re
import sys
import time
import yfinance as yf


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    stream=sys.stderr,
)
LOGGER = logging.getLogger("yahoo_finance")
TICKER_PATTERN = re.compile(r"^[A-Z0-9.^=_-]{1,32}$")
VALID_PERIODS = {"1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"}
MAX_RETRIES = 3


def _number(value):
    try:
        converted = float(value)
    except (TypeError, ValueError):
        return None
    return converted if math.isfinite(converted) else None


def validate_ticker(ticker):
    normalized = str(ticker or "").strip().upper()
    if not TICKER_PATTERN.fullmatch(normalized):
        raise ValueError("Enter a valid Yahoo Finance ticker (for example RELIANCE.NS or AAPL).")
    return normalized


def fetch_prices(ticker, period=None, start=None, end=None):
    symbol = validate_ticker(ticker)
    selected_period = period or os.environ.get("YAHOO_INITIAL_PERIOD", "5y")
    if not start and selected_period not in VALID_PERIODS:
        raise ValueError("YAHOO_INITIAL_PERIOD must be a supported yfinance period.")

    last_error = None
    for attempt in range(MAX_RETRIES):
        try:
            instrument = yf.Ticker(symbol)
            options = {"interval": "1d", "auto_adjust": False, "actions": False}
            if start:
                options["start"] = start
                if end:
                    options["end"] = end
            else:
                options["period"] = selected_period
            history = instrument.history(**options)
            if history is None or history.empty:
                LOGGER.warning("No daily prices returned for %s", symbol)
                return []

            records = []
            for timestamp, row in history.iterrows():
                price_date = timestamp.date().isoformat() if hasattr(timestamp, "date") else str(timestamp)[:10]
                close = _number(row.get("Close"))
                if close is None or close <= 0:
                    continue
                records.append(
                    {
                        "date": price_date,
                        "open": _number(row.get("Open")),
                        "high": _number(row.get("High")),
                        "low": _number(row.get("Low")),
                        "close": close,
                        "adjClose": _number(row.get("Adj Close")),
                        "volume": _number(row.get("Volume")),
                    }
                )
            return records
        except Exception as error:
            last_error = error
            LOGGER.warning(
                "Fetch attempt %s/%s failed for %s: %s",
                attempt + 1,
                MAX_RETRIES,
                symbol,
                error,
            )
            if attempt + 1 < MAX_RETRIES:
                time.sleep(2**attempt)

    raise RuntimeError(f"Unable to fetch Yahoo Finance data for {symbol}: {last_error}") from last_error


def run(payload):
    mode = payload.get("mode", "fetch")
    if mode == "fetch":
        rows = fetch_prices(
            payload.get("ticker"),
            payload.get("period"),
            payload.get("start"),
            payload.get("end"),
        )
        return {"ticker": validate_ticker(payload.get("ticker")), "prices": rows}
    if mode == "batch":
        results = []
        for item in payload.get("tickers", []):
            ticker = item.get("ticker")
            try:
                rows = fetch_prices(
                    ticker,
                    payload.get("period"),
                    item.get("start"),
                    payload.get("end"),
                )
                results.append({"ticker": validate_ticker(ticker), "prices": rows})
            except Exception as error:
                LOGGER.error("Batch fetch failed for %s: %s", ticker, error)
                results.append({"ticker": str(ticker or ""), "prices": [], "error": str(error)})
        return {"results": results}
    raise ValueError("Use mode 'fetch' or 'batch'.")


def main():
    try:
        payload = json.load(sys.stdin)
        result = run(payload)
        json.dump({"ok": True, **result}, sys.stdout, allow_nan=False)
    except Exception as error:
        LOGGER.error("Yahoo Finance request failed: %s", error)
        json.dump({"ok": False, "error": str(error)}, sys.stdout)
        sys.exit(1)


if __name__ == "__main__":
    main()
