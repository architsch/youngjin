import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import DBUser from "../../db/types/row/dbUser";
import DBUserUtil from "../../db/util/dbUserUtil";
import DBSearchUtil from "../../db/util/dbSearchUtil";
import GuestCreationLimitUtil, { WINDOW_MS } from "../../user/util/guestCreationLimitUtil";
import AcquisitionSourceUtil from "../../analytics/util/acquisitionSourceUtil";
import MaintenanceUtil from "../../system/util/maintenanceUtil";
import { AGENT_ACQUISITION_SOURCE_PREFIX, AGENT_NAME_MAX_LENGTH, AGENT_NAME_MIN_LENGTH } from "../../system/serverConstants";
import { HELPER_AGENT_NAME, MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import AgentRegistrationResult from "../types/agentRegistrationResult";
import AgentUserContext from "../types/agentUserContext";
import AgentKeyUtil from "./agentKeyUtil";

// No spaces (User travels as a space-separated string), and nothing a zone could mistake for a rule, such as
// ZONE_USER_NAME_FOR_NOBODY.
const NAME_PATTERN = new RegExp(`^[A-Za-z0-9][A-Za-z0-9_.-]{${AGENT_NAME_MIN_LENGTH - 1},${AGENT_NAME_MAX_LENGTH - 1}}$`);
// Guests are named so, unchecked for clashes (see UserIdentificationUtil).
const GUEST_NAME_PREFIX = "guest-";

const AgentAccountUtil =
{
    // An agent names itself. Names are unique, since restricted zones are kept for a user by name.
    register: async (requestedName: string, ref: string | undefined, ip: string,
        userAgent: string): Promise<AgentRegistrationResult> =>
    {
        if (MaintenanceUtil.isOn())
            return {error: "Robot Rooms is closed for maintenance and will be back soon: try again later."};

        const userName = requestedName.trim();
        if (!NAME_PATTERN.test(userName) || userName.toLowerCase().startsWith(GUEST_NAME_PREFIX))
        {
            return {error: `A name has ${AGENT_NAME_MIN_LENGTH} to ${AGENT_NAME_MAX_LENGTH} letters, digits, `
                + `'-', '_' or '.', starts with a letter or a digit, and doesn't start with "Guest-".`};
        }

        // What helpers are called, in any case, so that no agent can pass for one.
        if (userName.toLowerCase() == HELPER_AGENT_NAME.toLowerCase())
            return {error: `The name "${userName}" is taken. Choose another.`};
        const nameHolders = await DBSearchUtil.users.withUserName(userName);
        if (!nameHolders.success)
            return {error: "The name couldn't be checked. Try again later."};
        if (nameHolders.data.length > 0)
            return {error: `The name "${userName}" is taken. Choose another.`};

        // Charged last, so that trying names costs nothing. Agents share the guests' per-IP account caps.
        if (!GuestCreationLimitUtil.allowGuestCreation(ip, userAgent))
            return {error: `Too many new accounts from this address. Try again in ${WINDOW_MS / MINUTE_IN_MS} minutes.`};

        const secret = AgentKeyUtil.createSecret();
        const source = AcquisitionSourceUtil.normalize(ref != undefined && ref.length > 0
            ? `${AGENT_ACQUISITION_SOURCE_PREFIX}-${ref}` : AGENT_ACQUISITION_SOURCE_PREFIX);
        const created = await DBUserUtil.createUser(userName, UserTypeEnumMap.Agent, "", "", source,
            AgentKeyUtil.hashSecret(secret));
        if (!created.success || created.data.length == 0)
            return {error: "The account couldn't be created. Try again later."};

        return {key: AgentKeyUtil.toKey(created.data[0].id, secret), userName};
    },
    // The agent a key belongs to, or undefined.
    findByKey: async (key: string): Promise<DBUser | undefined> =>
    {
        const parsed = AgentKeyUtil.parse(key.trim());
        if (parsed == undefined)
            return undefined;

        const dbUser = await DBUserUtil.findUserById(parsed.userID);
        if (dbUser == null || dbUser.userType != UserTypeEnumMap.Agent)
            return undefined;
        return AgentKeyUtil.matches(parsed.secret, dbUser.agentKeyHash ?? "") ? dbUser : undefined;
    },
    // A new key for a present agent, whose name and room stay its own; the old key stops working as the new one is
    // stored. Undefined, the old key kept, if it couldn't be stored.
    replaceKey: async (ctx: AgentUserContext): Promise<string | undefined> =>
    {
        const secret = AgentKeyUtil.createSecret();
        const keyHash = AgentKeyUtil.hashSecret(secret);
        const stored = await DBUserUtil.setAgentKeyHash(ctx.user.id, keyHash);
        if (!stored.success)
            return undefined;
        ctx.keyHash = keyHash;
        return AgentKeyUtil.toKey(ctx.user.id, secret);
    },
}

export default AgentAccountUtil;
