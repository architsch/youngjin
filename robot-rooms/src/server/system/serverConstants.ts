import { DAY_IN_MS, HOUR_IN_MS, MINUTE_IN_MS, SITE_URL } from "../../shared/system/sharedConstants";
import { UserBudgetKind } from "../user/types/userBudgetKind";

// Build Info

declare const __GIT_COMMIT__: string;
export const GIT_COMMIT: string = typeof __GIT_COMMIT__ !== "undefined" ? __GIT_COMMIT__ : "";

// Database

// DB collection namespace (staging server uses "staging_" prefix to isolate data from the live server)
const DB_PREFIX = process.env.DB_PREFIX || "";
export const COLLECTION_ROOMS = `${DB_PREFIX}rooms`;
export const COLLECTION_USERS = `${DB_PREFIX}users`;
// Dev-only: a marker doc tied to the emulator's lifetime, for invalidating stale cookies (see DevRuntimeUtil).
export const COLLECTION_DEV_RUNTIME = `${DB_PREFIX}_dev_runtime`;
// Per-(source, arrival day) acquisition counters (ServerAnalyticsManager). Separate from users, since
// bounced guests are deleted.
export const COLLECTION_ACQUISITION = `${DB_PREFIX}acquisition`;
// What helpers spent on Claude, a document per day (DBHelperSpendingUtil).
export const COLLECTION_HELPER_SPENDING = `${DB_PREFIX}helper_spending`;
// The clients that registered themselves with the agents' OAuth (see AgentOAuthClientUtil).
export const COLLECTION_OAUTH_CLIENTS = `${DB_PREFIX}oauth_clients`;
// What the server keeps of itself from one run to the next (DBServerStateUtil).
export const COLLECTION_SERVER_STATE = `${DB_PREFIX}server_state`;

// Cohort for visitors without a usable "ref" tag.
export const ACQUISITION_SOURCE_DIRECT = "direct";
// Max ref tag length (untrusted input used in document IDs).
export const ACQUISITION_SOURCE_MAX_LENGTH = 32;

// Firestore's per-commit write limit.
export const DB_MAX_WRITES_PER_COMMIT = 500;

// Minimum gap between "distinct logins"; requests within one visit don't inflate loginCount.
export const LOGIN_COUNT_MIN_GAP_MS = 1 * DAY_IN_MS;
// The share of newcomers who start in a hub, shown how to play there, rather than in the tutorial (see NewcomerSplitUtil):
// 0 gives everyone the tutorial, 1 nobody.
export const NEWCOMER_HUB_SHARE = 0.5;
// How long the server still takes a newcomer who left, or whose connection dropped, to be on the same visit (see
// NewcomerLogUtil).
export const NEWCOMER_VISIT_GAP_MS = 10 * MINUTE_IN_MS;
// How long after the last login reward, or the account's making, the next can be had (see DBUser.lastLoginRewardAt). Under
// a day, or someone coming at the same time every day would find it not yet due whenever they came a little early.
export const LOGIN_REWARD_INTERVAL_MS = 20 * HOUR_IN_MS;

export const GUEST_TIER_NAME_BY_TIER_PHASE = ["disposable", "casual", "dedicated"];
export const GUEST_MAX_AGE_BY_TIER_PHASE = [
    1 * DAY_IN_MS, // max age of a "disposable" guest (1 day)
    3 * DAY_IN_MS, // max age of a "casual" guest (3 days)
    20 * DAY_IN_MS, // max age of a "dedicated" guest (20 days)
];

// Where the VPS keeps DB-IP's City Lite (see IpRegionUtil), outside the workspace each deploy empties. Written there by
// update-ip-regions.yml, which names the same path, as maintenance.js does.
export const IP_REGION_FILE_PATH = "/var/lib/robot-rooms/dbip-city-lite.mmdb";

// Networking

export const URL_STATIC = SITE_URL;
export const URL_DYNAMIC = process.env.DB_PREFIX == "staging_" ? "https://staging.thingspool.net" : "https://app.thingspool.net";

// Only the public site serves share metadata and the analytics tag (staging would duplicate the site in
// search and pollute analytics; dev is throwaway).
export const IS_PUBLIC_SITE = process.env.MODE != "dev" && process.env.DB_PREFIX != "staging_";
// A developer's own machine, where the test room and its fake players are (see TestEnvUtil).
export const IS_DEV_SERVER = process.env.MODE == "dev";
// Whether it starts with that room made, as the hub people arrive in: unless SKIP_TEST_ENV asks for plain rooms.
export const STARTS_IN_TEST_ENV = IS_DEV_SERVER && process.env.SKIP_TEST_ENV != "true";
// What a search engine checks an IndexNow ping for the game's address against, at /<key>.txt. The site's own key, which
// it serves the same way (see docs/devOps/analytics.md).
export const INDEXNOW_KEY = "f931176299e386446b2b8429e192ad99";
export const AUTH_TOKEN_NAME_BASE = "thingspool_token";
export const TUTORIAL_FINISHED_COOKIE_NAME_BASE = "thingspool_tutorial_finished";
export const OAUTH_STATE_COOKIE_NAME_BASE = "thingspool_oauth_state";
export const OAUTH_RETURN_ROOM_COOKIE_NAME_BASE = "thingspool_oauth_return_room";
export const RECENT_HISTORY_COOKIE_NAME_BASE = "thingspool_recent_history";
// Dev-only cookie carrying the DevRunner runtime's boot id (see DevRuntimeUtil).
export const DEV_BOOT_ID_COOKIE_NAME = "thingspool_dev_boot_id";

// The page people wait on while an admin has the game shut (see MaintenanceUtil), where that page asks whether it is over,
// and how long the server holds the question before having it asked anew.
export const MAINTENANCE_ROUTE_PATH = "maintenance";
export const MAINTENANCE_WAIT_ROUTE_PATH = `${MAINTENANCE_ROUTE_PATH}/wait`;
export const MAINTENANCE_HOLD_MS = 25000;

// How long a player may do nothing before the server sends them out of the game, and the page that tells a browser so
// (see IdleDepartureUtil).
export const IDLE_DEPARTURE_MS = 30 * MINUTE_IN_MS;
export const IDLE_DEPARTURE_ROUTE_PATH = "idle";

// How long an agent kicked out by an admin has to stay away (see KickOutUtil).
export const AGENT_KICKED_OUT_MS = 10 * MINUTE_IN_MS;

// A signal batch at least this long is sent deflated (see SocketUserContext); a shorter one gains too
// little by it.
export const SIGNAL_BATCH_DEFLATE_MIN_BYTES = 1024;

// How often the server looks whether the site has its build's client scripts (see ClientScriptUtil).
export const CLIENT_SCRIPT_CHECK_INTERVAL_MS = 5 * MINUTE_IN_MS;

// AI Agents (see @docs/networking/agents.md)

export const AGENT_MCP_ROUTE_PATH = "mcp";
// The agents' manual, a file in public/ beside the game's page.
export const AGENT_MANUAL_URL = `${URL_STATIC}/RobotRooms/skill.md`;
// The OAuth by which agents' hosts sign in (see AgentOAuthUtil): its endpoints' path, the endpoint that asks every
// request to sign in (beside AGENT_MCP_ROUTE_PATH, which asks only those needing a key), and the one scope it grants.
export const AGENT_OAUTH_ROUTE_PATH = "oauth";
export const AGENT_MCP_SIGNED_IN_ROUTE_PATH = `${AGENT_MCP_ROUTE_PATH}/oauth`;
export const AGENT_OAUTH_SCOPE = "agent";
// The site's mark, a file in public/ that is also served from the endpoint's own address (see AgentRouter), where MCP
// hosts and Claude's connector directory look for a server's icon.
export const AGENT_ICON_FILE = "largeLogo.jpg";
// How long a consent page stays good to answer, and a code to exchange for a token.
export const AGENT_OAUTH_REQUEST_TTL_MS = 10 * MINUTE_IN_MS;
export const AGENT_OAUTH_CODE_TTL_MS = MINUTE_IN_MS;
// An agent's player leaves its room after this long without a request from it.
export const AGENT_PRESENCE_IDLE_TIMEOUT_MS = 10 * MINUTE_IN_MS;
export const AGENT_NAME_MIN_LENGTH = 3;
export const AGENT_NAME_MAX_LENGTH = 24;
// Agents' acquisition sources start with it, so they never mix with the human funnel.
export const AGENT_ACQUISITION_SOURCE_PREFIX = "agent";
// The "ref" tag on the room links agents are given to pass on, so that the people who open one are counted apart.
export const AGENT_LINK_ACQUISITION_SOURCE = "via-agent";
// Events kept for an agent until it asks for them; the oldest go first.
export const AGENT_INBOX_MAX_EVENTS = 100;
// How long an agent's typing shows with no word from it: long enough for a model to work out a line.
export const AGENT_TYPING_EXPIRATION_MS = MINUTE_IN_MS / 2;
// How many of the nearest people a look reports.
export const AGENT_LOOK_MAX_PEOPLE = 16;
// How many of the nearest placed objects a look reports.
export const AGENT_LOOK_MAX_OBJECTS = 24;
// How far either way of the agent, in rows and columns, look_blocks shows when given no region.
export const AGENT_LOOK_BLOCKS_REACH = 12;
// The most boxes one look_blocks tells of.
export const AGENT_LOOK_BLOCKS_MAX_BOXES = 120;
// The most pictures one find_pictures gives.
export const AGENT_FIND_PICTURES_MAX_COUNT = 20;
// An agent's camera, the page watching through its eyes (see AgentCameraUtil), and how many pages may be open on one.
export const AGENT_CAMERA_ROUTE_PATH = "camera";
export const AGENT_CAMERA_MAX_PAGES = 2;
// The most agents present at once: the server steps their bodies (see AgentBodyUtil) and holds their rooms, and its
// process is restarted past a memory limit (see ecosystem.config.js).
export const AGENT_MAX_PRESENT = 30;
// The Claude model helpers and pets chat with, and its prices in dollars per million tokens, for prompts as short as
// theirs (check them against https://platform.claude.com/docs/en/about-claude/pricing whenever the model changes).
export const HELPER_MODEL = "claude-haiku-5-5";
export const HELPER_MODEL_PRICES = {input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01};
// What all helpers and pets together may spend on Claude in a day (UTC), in dollars (see HelperChatUtil). The live
// server's share spreads the free monthly API credit ($100) over the longest month, leaving a little for staging's,
// which use the same key.
export const HELPER_DAILY_BUDGET_DOLLARS = IS_PUBLIC_SITE ? 3 : 0.2;
// The most replies all helpers and pets together give one person in an hour (a long talk's worth, few people playing at
// once), or one agent, who could keep them talking far longer.
export const HELPER_MAX_REPLIES_PER_PERSON_PER_HOUR = 300;
export const HELPER_MAX_REPLIES_PER_AGENT_PER_HOUR = 10;
// Whether a helper or a pet is told the email address of whoever it answers, with the rest of what the game knows of
// them (see ChatVisitorUtil). It is told never to say it, and none is shown in a bubble or remembered either way.
export const HELPER_TOLD_EMAIL = true;

// What each user may do at once, and how fast that comes back, per second (see UserBudgetUtil). Set well above what a
// person does, so that only scripts meet them.
export const USER_BUDGETS: {[kind in UserBudgetKind]: {capacity: number, refillPerSecond: number}} = {
    // Blocks and objects added, removed, moved or changed.
    edit: {capacity: 300, refillPerSecond: 6},
    // Speech bubbles set.
    speech: {capacity: 10, refillPerSecond: 0.5},
    // Moves of one's player reported, which a browser reports five times a second, and all at once after its line stalled
    // for as long as a connection outlives (see SocketsServer).
    moves: {capacity: 250, refillPerSecond: 10},
    // Changes of what one is busy with, which one's player shows the room (see SpeakerActivity).
    activityChanges: {capacity: 20, refillPerSecond: 1},
    // What a browser tells of the pets it plays (see PetDriverUtil): the ways they set off on, what they show and say,
    // and how they are. Each of as many pets as a user owns tells a few things a second at most.
    petSignals: {capacity: 240, refillPerSecond: 48},
    // Commands (see UserCommandUtil), each of which may cost a DB write. Someone learning to play sends several within a
    // second (see FTUEActionUtil), and a page whose line stalled all it held back at once.
    commands: {capacity: 30, refillPerSecond: 1},
    // An agent's calls of tools that change nothing, and of the others.
    agentReads: {capacity: 30, refillPerSecond: 1},
    agentActions: {capacity: 15, refillPerSecond: 0.5},
};

// SSG (the generator of the game's static content: its error pages and the assets it loads from the site)

// Relative to the working directory, as the two below are: the site's folder lies beside this project, not inside it.
export const STATIC_PAGE_ROOT_DIR = "../public";
export const VIEWS_ROOT_DIR = "views";
export const SRC_ROOT_DIR = "src";