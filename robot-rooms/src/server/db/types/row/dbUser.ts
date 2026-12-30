import { DBRow } from "./dbRow";
import { UserType } from "../../../../shared/user/types/userType";
import { Inventory } from "../../../../shared/inventory/types/inventory";
import HomeRent from "../../../object/types/homeRent";
import UserRegion from "../../../user/types/userRegion";

export default interface DBUser extends DBRow
{
    id?: string;
    version: number;
    userName: string;
    userType: UserType;
    email: string;
    singlePlayerMode: string; // "" if not in singlePlayer mode.
    lastRoomID: string;
    lastLoginAt: number;
    // Where their last visit came from, if known (see IpRegionUtil); an agent's never is, as its host's isn't its own.
    lastRegion: UserRegion;
    createdAt: number;
    loginCount: number;
    ownedRoomID: string;
    ftue: string; // ftue = (first-time user experience)
    // First-touch "ref" source; never overwritten.
    acquisitionSource: string;
    // Recorded funnel milestones, one letter each (FunnelMilestoneEnumMap). Append-only (unlike ftue).
    funnel: string;
    playerMetadata: {[key: string]: string};
    // What the user holds, written by DBInventoryUtil, and its dollars also with what they pay for (see DBPetUtil,
    // DBHomeRentUtil).
    inventory: Inventory;
    // When a login's reward was last given (see DBInventoryUtil.claimLoginReward), or else when the row was made, which
    // keeps a user's first login from earning one.
    lastLoginRewardAt: number;
    // Whether a guest's welcome reward is still to be given, as they first enter a multiplayer room (see
    // DBInventoryUtil.claimWelcomeReward); a new guest's row alone starts with it.
    welcomeRewardDue: boolean;
    // An agent's secret, hashed (see AgentKeyUtil); "" for everyone else.
    agentKeyHash: string;
    // What the helpers and pets the user has talked with remember of them (see ChatMemoryUtil): one text for all of
    // them, and one for each they have talked with, by its id. Written by DBChatMemoryUtil alone.
    chatMemory: {[key: string]: string};
    // The homes the user has paid to rent, some of which may be over. Written by DBHomeRentUtil alone.
    homeRents: HomeRent[];
}