import App from "../../app";
import RestAPI, { RestAPIResponse } from "../api/restAPI";
import { USER_API_ROUTE_PATH } from "../../../shared/system/sharedConstants";
import { tryStartClientProcess } from "../../system/types/clientProcess";
import RoomIdUtil from "../../../shared/room/util/roomIdUtil";

const UserAPIClient =
{
    // Leaves for the provider (see SignInProviderNameMap), naming the room to come back to, whichever account the
    // person then holds.
    signIn: (providerID: string): void =>
    {
        tryStartClientProcess("pageTerminated", 1, 0);
        const roomID = App.getCurrentRoom()?.id ?? "";
        window.location.href = getURL(`login_${providerID}`)
            + (RoomIdUtil.isRoomID(roomID) ? `?roomID=${roomID}` : "");
    },
    logout: async (): Promise<RestAPIResponse> =>
    {
        tryStartClientProcess("pageTerminated", 1, 0);
        return await RestAPI.post(getURL("logout"));
    },
    restartTutorial: async (): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("restart_tutorial"));
    },
    // Admins only. The response's data says whether the server stored it ({stored}), and so won't forget it on a restart.
    setShutdown: async (on: boolean): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("shutdown"), { data: { on } });
    },
    // These are admins' only too (see UserModerationUtil). All a user's document holds comes as {details}.
    getDetails: async (userID: string): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("details"), { data: { userID } });
    },
    // What they did in the game of late comes as {log}, the latest first (see VisitorLogEntry).
    getLog: async (userID: string): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("log"), { data: { userID } });
    },
    // {wasPresent, stored}: whether they were still in the game, and as for the shutdown.
    kickOut: async (userID: string, blacklisting: boolean): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("kick_out"), { data: { userID, blacklisting } });
    },
    // The blacklist comes as {users}, from a change to it too, with {stored}.
    getBlacklist: async (): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("blacklist"));
    },
    addToBlacklist: async (userName: string): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("blacklist_add"), { data: { userName } });
    },
    removeFromBlacklist: async (userID: string): Promise<RestAPIResponse> =>
    {
        return await RestAPI.post(getURL("blacklist_remove"), { data: { userID } });
    },
}

function getURL(type: string): string
{
    return `${App.getEnv().rest_api_server_url}/${USER_API_ROUTE_PATH}/${type}`;
}

export default UserAPIClient;