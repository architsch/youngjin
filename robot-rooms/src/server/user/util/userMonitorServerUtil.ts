import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";
import UserMonitorSignal from "../../../shared/user/types/userMonitorSignal";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import SocketUserContext from "../../sockets/types/socketUserContext";
import ServerUserManager from "../serverUserManager";
import VisitorLogUtil from "./visitorLogUtil";

// What each connection was last told. A page that connects again has missed what was sent meanwhile, and its new
// connection (see SocketUserContext.takeOver) isn't here, so it is told anew.
const lastToldByConnection = new WeakMap<object, string>();

// Keeps admins, and nobody else, told of who is in the game, in which room, what room that is and since when (see
// UserMonitor): people and agents alike, ghosts, and whoever has lost their connection for a moment; of who has left it
// of late; and of when each last did something and how long they have been in the game (see VisitorLogUtil). An agent,
// never an admin, is told nothing.
const UserMonitorServerUtil =
{
    // Queues what has changed, for the flush that follows.
    stepAll: (): void =>
    {
        tell(findAdmins());
    },
    // Tells the admins in a room at once of someone who has come into it, since it sets off an alarm.
    announceArrival: (roomID: string, userID: string): void =>
    {
        const admins = findAdmins().filter(({user}) =>
            user.id != userID && ServerRoomManager.currentRoomIDByUserID[user.id] == roomID);
        tell(admins);
        for (const admin of admins)
            admin.processAllPendingSignalsToUser();
    },
}

function findAdmins(): SocketUserContext[]
{
    return Object.values(ServerUserManager.socketUserContexts)
        .filter(ctx => ctx instanceof SocketUserContext)
        .filter(({user}) => RoomValidationUtil.userIsAdmin(user));
}

function tell(admins: SocketUserContext[]): void
{
    if (admins.length == 0)
        return;
    const entries = getEntries();
    const told = JSON.stringify(entries);
    for (const admin of admins)
    {
        if (lastToldByConnection.get(admin.socket) == told)
            continue;
        lastToldByConnection.set(admin.socket, told);
        admin.addPendingSignalToUser("userMonitorSignal", new UserMonitorSignal(entries));
    }
}

function getEntries(): UserMonitorEntry[]
{
    const present = Object.values(ServerUserManager.socketUserContexts).map(({user, singlePlayerMode, roomEnteredAt}) => {
        const roomID = ServerRoomManager.currentRoomIDByUserID[user.id] ?? singlePlayerMode;
        return {
            userID: user.id,
            userName: user.userName,
            isAdmin: RoomValidationUtil.userIsAdmin(user),
            present: true,
            roomID,
            roomDesc: ServerRoomManager.roomRuntimeMemories[roomID]?.room.roomDesc ?? "",
            enteredAt: roomEnteredAt,
            ...VisitorLogUtil.getTimes(user.id),
        };
    });
    return [...present, ...VisitorLogUtil.getAbsent(Date.now())];
}

export default UserMonitorServerUtil;
