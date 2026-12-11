/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as binanceP2pState from "../binanceP2pState.js";
import type * as binanceP2pSync from "../binanceP2pSync.js";
import type * as binanceSpotState from "../binanceSpotState.js";
import type * as binanceSpotSync from "../binanceSpotSync.js";
import type * as binanceState from "../binanceState.js";
import type * as binanceSync from "../binanceSync.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as ledger from "../ledger.js";
import type * as lib_binanceHttp from "../lib/binanceHttp.js";
import type * as lib_binanceRecords from "../lib/binanceRecords.js";
import type * as lib_positionOpen from "../lib/positionOpen.js";
import type * as lib_spotCost from "../lib/spotCost.js";
import type * as lib_tradeGroup from "../lib/tradeGroup.js";
import type * as lib_tradeImport from "../lib/tradeImport.js";
import type * as lib_tradeLiquidation from "../lib/tradeLiquidation.js";
import type * as lib_tradeTransactions from "../lib/tradeTransactions.js";
import type * as liquidations from "../liquidations.js";
import type * as mistakes from "../mistakes.js";
import type * as portfolio from "../portfolio.js";
import type * as positionTimes from "../positionTimes.js";
import type * as sessions from "../sessions.js";
import type * as trades from "../trades.js";
import type * as userSettings from "../userSettings.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  binanceP2pState: typeof binanceP2pState;
  binanceP2pSync: typeof binanceP2pSync;
  binanceSpotState: typeof binanceSpotState;
  binanceSpotSync: typeof binanceSpotSync;
  binanceState: typeof binanceState;
  binanceSync: typeof binanceSync;
  crons: typeof crons;
  http: typeof http;
  ledger: typeof ledger;
  "lib/binanceHttp": typeof lib_binanceHttp;
  "lib/binanceRecords": typeof lib_binanceRecords;
  "lib/positionOpen": typeof lib_positionOpen;
  "lib/spotCost": typeof lib_spotCost;
  "lib/tradeGroup": typeof lib_tradeGroup;
  "lib/tradeImport": typeof lib_tradeImport;
  "lib/tradeLiquidation": typeof lib_tradeLiquidation;
  "lib/tradeTransactions": typeof lib_tradeTransactions;
  liquidations: typeof liquidations;
  mistakes: typeof mistakes;
  portfolio: typeof portfolio;
  positionTimes: typeof positionTimes;
  sessions: typeof sessions;
  trades: typeof trades;
  userSettings: typeof userSettings;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
