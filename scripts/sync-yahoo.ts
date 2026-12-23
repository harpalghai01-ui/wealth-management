import { syncYahooMarketPrices } from "../lib/db";

syncYahooMarketPrices(true)
  .then((result) => {
    console.info(JSON.stringify(result));
    if (result.errors.length) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error("Yahoo Finance sync failed:", error);
    process.exitCode = 1;
  });
