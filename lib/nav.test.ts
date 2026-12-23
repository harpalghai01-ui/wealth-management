import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeNavHistoryUrl, parseLatestNav, parseNavHistory } from "./nav";

test("parses MFAPI NAV data and its day-month-year date", () => {
  assert.deepEqual(
    parseLatestNav({
      meta: { scheme_code: 113177 },
      data: [{ date: "13-11-2026", nav: "180.50770" }],
      status: "SUCCESS",
    }),
    { nav: 180.5077, date: "2026-11-13" },
  );
});

test("supports ISO dates and rejects invalid dates", () => {
  assert.deepEqual(parseLatestNav([{ date: "2026-11-13", nav: "42.5" }]), {
    nav: 42.5,
    date: "2026-11-13",
  });
  assert.equal(parseLatestNav({ data: [{ date: "31-02-2026", nav: "42.5" }] }), null);
});

test("parses and sorts a complete mutual fund NAV history", () => {
  assert.deepEqual(
    parseNavHistory({
      meta: { scheme_code: 140225 },
      data: [
        { date: "18-12-2026", nav: "108.95800" },
        { date: "17-12-2026", nav: "108.30100" },
        { date: "16-12-2026", nav: "107.90100" },
        { date: "16-12-2026", nav: "108.00100" },
        { date: "31-02-2026", nav: "1" },
      ],
    }),
    [
      { date: "2026-12-16", nav: 108.001 },
      { date: "2026-12-17", nav: 108.301 },
      { date: "2026-12-18", nav: 108.958 },
    ],
  );
});

test("uses the MFAPI base URL for history while preserving custom latest endpoints", () => {
  assert.equal(
    normalizeNavHistoryUrl("https://api.mfapi.in/mf/140225/latest"),
    "https://api.mfapi.in/mf/140225",
  );
  assert.equal(
    normalizeNavHistoryUrl("https://example.test/nav/latest"),
    "https://example.test/nav/latest",
  );
});
