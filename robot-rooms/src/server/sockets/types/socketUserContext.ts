import socketIO from "socket.io";
import User from "../../../shared/user/types/user";
import EncodableData from "../../../shared/networking/types/encodableData";
import { Inventory } from "../../../shared/inventory/types/inventory";
import UserContext from "./userContext";
import UserJoinHints from "./userJoinHints";
import SocketSignalQueue from "./socketSignalQueue";

export default class SocketUserContext implements UserContext
{
    socket: socketIO.Socket;
    user: User;
    singlePlayerMode: string = "";
    funnel: string;
    loginCount: number;
    inventory: Inventory;
    welcomeRewardDue: boolean;
    signalThrottleTimestamps: {[signalType: string]: number} = {};

    private readonly pendingSignalsToUser: SocketSignalQueue;

    constructor(socket: socketIO.Socket)
    {
        this.socket = socket;
        this.user = socket.handshake.auth.user as User;
        this.funnel = (socket.handshake.auth.funnel as string) ?? "";
        this.loginCount = (socket.handshake.auth.loginCount as number) ?? 0;
        this.inventory = {...socket.handshake.auth.inventory};
        this.welcomeRewardDue = socket.handshake.auth.welcomeRewardDue === true;
        this.pendingSignalsToUser = new SocketSignalQueue(socket);
    }

    get isInSinglePlayerRoom(): boolean
    {
        return this.singlePlayerMode != "";
    }

    notifyRoomReloadStarted(): void
    {
        this.socket.emit("roomReloadStarted");
    }

    isConnected(): boolean
    {
        return this.socket.connected;
    }

    disconnect(redirectURL?: string): void
    {
        if (redirectURL != undefined)
            this.socket.emit("forceRedirect", redirectURL);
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

    tryUpdateLatestPendingSignalToUser(signalType: string, signalDataUpdateMethod: (signal: EncodableData) => void): boolean
    {
        return this.pendingSignalsToUser.updateLatest(signalType, signalDataUpdateMethod);
    }

    clearAllPendingSignalsToUser()
    {
        this.pendingSignalsToUser.clear();
    }

    processAllPendingSignalsToUser()
    {
        this.pendingSignalsToUser.flush();
    }
}
