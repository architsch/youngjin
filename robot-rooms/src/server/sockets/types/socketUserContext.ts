import socketIO from "socket.io";
import User from "../../../shared/user/types/user";
import EncodableData from "../../../shared/networking/types/encodableData";
import { Inventory } from "../../../shared/inventory/types/inventory";
import ChatTalk from "../../../shared/object/types/chatTalk";
import { VIEW_DEGREES } from "../../../shared/object/util/npcFacingUtil";
import RecentHistoryEntry from "../../agent/types/recentHistoryEntry";
import HomeRent from "../../object/types/homeRent";
import UserContext from "./userContext";
import UserJoinHints from "./userJoinHints";
import SocketSignalQueue from "./socketSignalQueue";

const MAX_PAGE_ID_LENGTH = 64;

export default class SocketUserContext implements UserContext
{
    socket: socketIO.Socket;
    user: User;
    singlePlayerMode: string = "";
    funnel: string;
    loginCount: number;
    inventory: Inventory;
    welcomeRewardDue: boolean;
    homeRents: HomeRent[];
    signalThrottleTimestamps: {[signalType: string]: number} = {};
    lastActedAt: number = Date.now();
    roomEnteredAt: number = Date.now();
    viewDegrees: number = VIEW_DEGREES;
    recentHistory: RecentHistoryEntry[];
    chatTalk: ChatTalk | undefined = undefined;

    private readonly pendingSignalsToUser: SocketSignalQueue;

    constructor(socket: socketIO.Socket)
    {
        this.socket = socket;
        this.user = socket.handshake.auth.user as User;
        this.funnel = (socket.handshake.auth.funnel as string) ?? "";
        this.loginCount = (socket.handshake.auth.loginCount as number) ?? 0;
        this.inventory = {...socket.handshake.auth.inventory};
        this.welcomeRewardDue = socket.handshake.auth.welcomeRewardDue === true;
        this.homeRents = (socket.handshake.auth.homeRents as HomeRent[] | undefined) ?? [];
        this.recentHistory = (socket.handshake.auth.recentHistory as RecentHistoryEntry[] | undefined) ?? [];
        this.pendingSignalsToUser = new SocketSignalQueue(socket);
    }

    get isInSinglePlayerRoom(): boolean
    {
        return this.singlePlayerMode != "";
    }

    // The page the connection comes from, as it names itself anew each time it is loaded (see SocketsClient); "" if it
    // names none.
    get pageID(): string
    {
        const page = this.socket.handshake.auth.page;
        return (typeof page == "string" && page.length <= MAX_PAGE_ID_LENGTH) ? page : "";
    }

    get isMobile(): boolean
    {
        return /Mobi|Android/i.test(this.socket.handshake.headers["user-agent"] ?? "");
    }

    // Whether a script seems to run the browser, by the page's word (see SocketsClient) or the browser's own.
    get isAutomated(): boolean
    {
        const {auth, headers} = this.socket.handshake;
        return auth.automated === true || /Headless/i.test(headers["user-agent"] ?? "");
    }

    // The same page connected again: its new connection carries this context on (see SeatHoldUtil).
    takeOver(socket: socketIO.Socket): void
    {
        this.socket = socket;
        this.pendingSignalsToUser.socket = socket;
        this.pendingSignalsToUser.clear();
    }

    notifyRoomReloadStarted(): void
    {
        this.socket.emit("roomReloadStarted");
    }

    isConnected(): boolean
    {
        return this.socket.connected;
    }

    disconnect(redirectURL?: string, noReturn: boolean = false): void
    {
        if (redirectURL != undefined)
            this.socket.emit("forceRedirect", redirectURL, noReturn);
        this.socket.disconnect(true);
    }

    getJoinHints(): UserJoinHints
    {
        const auth = this.socket.handshake.auth;
        return {
            targetRoomID: auth.targetRoomID as string | undefined,
            roomEditorOpen: auth.roomEditorOpen === true,
        };
    }

    addPendingSignalToUser(signalType: string, signalData: EncodableData)
    {
        this.pendingSignalsToUser.add(signalType, signalData);
    }

    // The browser has applied its own change already.
    addOwnSignalToUser(_signalType: string, _signalData: EncodableData): void
    {
    }

    clearAllPendingSignalsToUser()
    {
        this.pendingSignalsToUser.clear();
    }

    // Without a connection, what is waiting goes nowhere: a page that comes back is sent its room whole.
    processAllPendingSignalsToUser()
    {
        if (this.socket.connected)
            this.pendingSignalsToUser.flush();
        else
            this.pendingSignalsToUser.clear();
    }
}
