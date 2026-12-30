import User from "../../../shared/user/types/user";
import EncodableData from "../../../shared/networking/types/encodableData";
import { Inventory } from "../../../shared/inventory/types/inventory";
import ChatTalk from "../../../shared/object/types/chatTalk";
import RecentHistoryEntry from "../../agent/types/recentHistoryEntry";
import HomeRent from "../../object/types/homeRent";
import UserJoinHints from "./userJoinHints";

// A connected user, whatever carries them: a browser's socket (SocketUserContext) or an AI agent's requests
// (AgentUserContext). Rooms and managers hold users only through this.
export default interface UserContext
{
    user: User;
    // The single-player mode whose room the user is in (see SinglePlayerModeConfigMap), "" for none.
    singlePlayerMode: string;
    readonly isInSinglePlayerRoom: boolean;

    // Recorded funnel milestones from the authenticated row, so analytics can skip DB reads on the edit path.
    // Not on User, which is serialized to the browser. Kept in sync by ServerAnalyticsManager.
    funnel: string;
    // The login this visit belongs to (see DBUserUtil.getLoginCount), by which a helper greets each visitor once a login.
    loginCount: number;
    // What the user holds, as read from the row on connecting and kept up to date since (see ServerInventoryManager).
    inventory: Inventory;
    // Whether the row said, on connecting, that a guest's welcome reward is still to be given (see
    // ServerInventoryManager.giveWelcomeReward); false once it has been tried.
    welcomeRewardDue: boolean;
    // The homes they have paid to rent, as read from the row and kept up to date likewise (see HomeRentServerUtil).
    homeRents: HomeRent[];

    // When each throttled signal type was last let through (see UserSignalDispatchUtil).
    signalThrottleTimestamps: {[signalType: string]: number};
    // When the user last did anything, their arrival to begin with (see IdleDepartureUtil).
    lastActedAt: number;
    // When they came into the room they are in, a single-player one included (see UserMonitorServerUtil).
    roomEnteredAt: number;
    // How far to each side of the way they face they see, in degrees: what their page last told (see UserViewSignal), or
    // VIEW_DEGREES for an agent, which has none.
    viewDegrees: number;
    // What they said and did of late (see RecentHistoryUtil), on connecting what their browser has kept of it (see
    // RecentHistoryCookieUtil), and the helper and the pet they are talking with, if any (see ChatTalkUtil).
    recentHistory: RecentHistoryEntry[];
    chatTalk: ChatTalk | undefined;

    addPendingSignalToUser(signalType: string, signalData: EncodableData): void;
    // A change the user made, which their own client has applied already (see SocketRoomContext.multicastSignalFromUser):
    // nothing to send them, but whatever else shows the room through their eyes needs it (see AgentCameraUtil).
    addOwnSignalToUser(signalType: string, signalData: EncodableData): void;
    // Drops what is queued, for when the signal queued next replaces all of it (see
    // ServerRoomManager.loadRoomFile).
    clearAllPendingSignalsToUser(): void;
    // Delivers what is queued (see SocketsServer's flush).
    processAllPendingSignalsToUser(): void;

    // Told at once rather than with the next batch, so the client waits as for a lost connection.
    notifyRoomReloadStarted(): void;
    // False once the connection is gone, which the stale-connection sweep acts on (see SocketsServer).
    isConnected(): boolean;
    // Ends the connection; a browser is sent to redirectURL, if given. With noReturn, going back from there leads there
    // again, not to the game (see mypage.ejs).
    disconnect(redirectURL?: string, noReturn?: boolean): void;
    getJoinHints(): UserJoinHints;
}
