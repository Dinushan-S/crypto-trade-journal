import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
crons.interval('Sync Binance USD-M Futures', { minutes: 60 }, internal.binanceState.scheduledSync);
crons.interval('Sync Binance P2P ledger', { minutes: 60 }, internal.binanceP2pState.scheduledSync);
crons.interval('Sync Binance Spot fills', { minutes: 60 }, internal.binanceSpotState.scheduledSync);
export default crons;
