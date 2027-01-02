import RemoveObjectSignal from "../../object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../object/types/setObjectMetadataSignal";
import RoomTexturePackChangedSignal from "../../room/types/roomTexturePackChangedSignal";
import RoomPrefsChangedSignal from "../../room/types/roomPrefsChangedSignal";
import AddObjectSignal from "../../object/types/addObjectSignal";
import SetObjectTransformSignal from "../../object/types/setObjectTransformSignal";
import SetObjectPathSignal from "../../object/types/setObjectPathSignal";
import ObjectCollectedSignal from "../../object/types/objectCollectedSignal";
import InjectPetSignal from "../../object/types/injectPetSignal";
import PetChatSignal from "../../object/types/petChatSignal";
import ResurrectPetSignal from "../../object/types/resurrectPetSignal";
import ResurrectPetResultSignal from "../../object/types/resurrectPetResultSignal";
import RentHomeSignal from "../../object/types/rentHomeSignal";
import RentHomeResultSignal from "../../object/types/rentHomeResultSignal";
import TerminateRentSignal from "../../object/types/terminateRentSignal";
import InventorySignal from "../../inventory/types/inventorySignal";
import LoginRewardSignal from "../../inventory/types/loginRewardSignal";
import BuyItemSignal from "../../inventory/types/buyItemSignal";
import BuyItemResultSignal from "../../inventory/types/buyItemResultSignal";
import HoldObjectSignal from "../../object/types/holdObjectSignal";
import UserCommandSignal from "../../user/types/userCommandSignal";
import UserInputSignal from "../../user/types/userInputSignal";
import FrameRateReportSignal from "../../user/types/frameRateReportSignal";
import UserViewSignal from "../../user/types/userViewSignal";
import SetCookieSignal from "../../user/types/setCookieSignal";
import UserMonitorSignal from "../../user/types/userMonitorSignal";
import TutorialStepSignal from "../../singlePlayer/types/tutorialStepSignal";
import { LOW_FRAME_RATE_REPORT_INTERVAL_MS } from "../../system/sharedConstants";
import RequestRoomChangeSignal from "../../room/types/requestRoomChangeSignal";
import RoomChangedSignal from "../../room/types/roomChangedSignal";
import RoomChangeRejectedSignal from "../../room/types/roomChangeRejectedSignal";
import AddVoxelBlockSignal from "../../voxel/types/update/addVoxelBlockSignal";
import MoveVoxelBlockSignal from "../../voxel/types/update/moveVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../voxel/types/update/removeVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../voxel/types/update/setVoxelQuadTextureSignal";
import EditLessonSpotSignal from "../../voxel/types/editLessonSpotSignal";
import EditLessonSpotResultSignal from "../../voxel/types/editLessonSpotResultSignal";
import BufferState from "../types/bufferState";
import SignalTypeConfig from "../types/signalTypeConfig";

// Signal routing requirements:
// - client -> server: an "emit..." method in socketsClient.ts and a handler in UserSignalDispatchUtil.
// - server -> client: unicastSignal/multicastSignal (socketRoomContext.ts) or
//   addPendingSignalToUser (socketUserContext.ts).

const signalTypeConfigPairs: [number, SignalTypeConfig][] = [
    // Room Signals

    [0, { // Unidirectional (client -> server)
        // Client requests to join a room.
        signalType: "requestRoomChangeSignal",
        minClientToServerSendInterval: 2000, // This is necessary because this signal may cost a DB query each time it gets sent.
        decode: (bufferState: BufferState) => RequestRoomChangeSignal.decode(bufferState),
    }],
    [1, { // Unidirectional (client <- server)
        // Server answers requestRoomChangeSignal; the client loads the room.
        signalType: "roomChangedSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => RoomChangedSignal.decode(bufferState),
    }],
    [13, { // Unidirectional (client <- server)
        // Sent instead of roomChangedSignal when the user can't enter (e.g. the room is full); the client
        // stops waiting and shows the reason.
        signalType: "roomChangeRejectedSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => RoomChangeRejectedSignal.decode(bufferState),
    }],

    // Object Signals

    [2, { // Bidirectional (client <-> server)
        // Client requests an add (server validates and relays), or the server announces one (e.g. a player joins).
        signalType: "addObjectSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => AddObjectSignal.decode(bufferState),
    }],
    [3, { // Bidirectional (client <-> server)
        // Client requests a removal (server validates and relays), or the server announces one (e.g. a player leaves).
        signalType: "removeObjectSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => RemoveObjectSignal.decode(bufferState),
    }],
    [4, { // Bidirectional (client <-> server)
        // Clients send their object's transform; the server applies physics as needed and relays it.
        signalType: "setObjectTransformSignal",
        minClientToServerSendInterval: 0, // should be 0 because object-syncing may happen at an extremely high frequency.
        decode: (bufferState: BufferState) => SetObjectTransformSignal.decode(bufferState),
    }],
    [5, { // Bidirectional (client <-> server)
        // Client sets object metadata (e.g. a canvas image); the server validates and relays.
        signalType: "setObjectMetadataSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => SetObjectMetadataSignal.decode(bufferState),
    }],

    // Voxel Signals

    [6, { // Bidirectional (client <-> server)
        // Client adds a block; the server validates and relays.
        signalType: "addVoxelBlockSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => AddVoxelBlockSignal.decode(bufferState),
    }],
    [7, { // Bidirectional (client <-> server)
        // Client removes a block; the server validates and relays.
        signalType: "removeVoxelBlockSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => RemoveVoxelBlockSignal.decode(bufferState),
    }],
    [8, { // Bidirectional (client <-> server)
        // Client moves a block; the server validates and relays.
        signalType: "moveVoxelBlockSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => MoveVoxelBlockSignal.decode(bufferState),
    }],
    [9, { // Bidirectional (client <-> server)
        // Client sets a quad texture; the server validates and relays.
        signalType: "setVoxelQuadTextureSignal",
        minClientToServerSendInterval: 0,
        decode: (bufferState: BufferState) => SetVoxelQuadTextureSignal.decode(bufferState),
    }],

    // User Signals

    [10, { // Unidirectional (client -> server)
        // Client sends a user command (e.g. finish tutorial); the server processes it.
        signalType: "userCommandSignal",
        minClientToServerSendInterval: 0, // paid for from a budget instead (see UserSignalDispatchUtil).
        decode: (bufferState: BufferState) => UserCommandSignal.decode(bufferState),
    }],
    // (Index 11 is retired, not reused, so an old client bundle can't misread a new signal.)
    [12, { // Unidirectional (client <- server)
        // Server broadcasts a texture pack change (made via the REST API); clients swap the voxel texture
        // without reloading the room.
        signalType: "roomTexturePackChangedSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => RoomTexturePackChangedSignal.decode(bufferState),
    }],
    [15, { // Unidirectional (client <- server)
        // Server broadcasts a room prefs change (made via the REST API); clients apply it to the scene.
        signalType: "roomPrefsChangedSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => RoomPrefsChangedSignal.decode(bufferState),
    }],
    // (Indices 14 and 16 are retired too.)
    [17, { // Unidirectional (client -> server)
        // An admin's edit-mode selection taking hold of a helper or letting go of it, which stands it still meanwhile.
        signalType: "holdObjectSignal",
        minClientToServerSendInterval: 0, // never throttled: a dropped letting-go would leave the helper held.
        decode: (bufferState: BufferState) => HoldObjectSignal.decode(bufferState),
    }],
    // (Index 18 is retired too.)
    [19, { // Bidirectional (client <-> server)
        // Where an object goes next, which clients play out by themselves: one the server moves (e.g. a dollar bill on
        // the wind), or a pet, whose owner's client says where it goes and the server relays it.
        signalType: "setObjectPathSignal",
        minClientToServerSendInterval: 0, // paid for from a budget instead (see UserSignalDispatchUtil).
        decode: (bufferState: BufferState) => SetObjectPathSignal.decode(bufferState),
    }],
    [20, { // Unidirectional (client <- server)
        // All a user holds, as they connect and whenever it changes.
        signalType: "inventorySignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => InventorySignal.decode(bufferState),
    }],
    [21, { // Unidirectional (client <- server)
        // That someone has collected an object (e.g. a dollar bill), just before it goes.
        signalType: "objectCollectedSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => ObjectCollectedSignal.decode(bufferState),
    }],
    [22, { // Unidirectional (client <- server)
        // What coming back has earned a user, as they arrive, or a new guest's first multiplayer room.
        signalType: "loginRewardSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => LoginRewardSignal.decode(bufferState),
    }],
    [23, { // Unidirectional (client -> server)
        // A user asking to spend dollars on an item (e.g. a shape for their character).
        signalType: "buyItemSignal",
        minClientToServerSendInterval: 500, // This is necessary because this signal may cost a DB transaction each time it gets sent.
        decode: (bufferState: BufferState) => BuyItemSignal.decode(bufferState),
    }],
    [24, { // Unidirectional (client <- server)
        // How that ended, after what they hold now.
        signalType: "buyItemResultSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => BuyItemResultSignal.decode(bufferState),
    }],
    [25, { // Bidirectional (client <-> server)
        // A user asks to put a battery or a wrench into a pet, for dollars; the server tells the room that they have.
        signalType: "injectPetSignal",
        minClientToServerSendInterval: 0, // paid for from a budget instead (see UserSignalDispatchUtil).
        decode: (bufferState: BufferState) => InjectPetSignal.decode(bufferState),
    }],
    [26, { // Unidirectional (client <- server)
        // Someone speaking to a pet, and what it answers them, told to the browser that plays it.
        signalType: "petChatSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => PetChatSignal.decode(bufferState),
    }],
    [27, { // Unidirectional (client -> server)
        // Client tells the server its user gave the page input: they are doing something (see IdleDepartureUtil).
        signalType: "userInputSignal",
        minClientToServerSendInterval: 0, // the page sends it seldom (see UserInputReportUtil); it costs nothing.
        decode: (bufferState: BufferState) => UserInputSignal.decode(bufferState),
    }],
    [28, { // Unidirectional (client -> server)
        // A user asking to rent a home at a rent kiosk, for dollars, or to extend their rent of it, for nothing.
        signalType: "rentHomeSignal",
        minClientToServerSendInterval: 500, // This is necessary because this signal may cost a DB transaction each time it gets sent.
        decode: (bufferState: BufferState) => RentHomeSignal.decode(bufferState),
    }],
    [29, { // Unidirectional (client <- server)
        // How that ended, after what the kiosk now says and what they hold.
        signalType: "rentHomeResultSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => RentHomeResultSignal.decode(bufferState),
    }],
    [30, { // Unidirectional (client -> server)
        // Client tells the server its frame rate has stayed too low, to be logged (see FrameRateLogUtil).
        signalType: "frameRateReportSignal",
        // Half the page's own interval, which a report may arrive within, delayed by the network.
        minClientToServerSendInterval: LOW_FRAME_RATE_REPORT_INTERVAL_MS / 2,
        decode: (bufferState: BufferState) => FrameRateReportSignal.decode(bufferState),
    }],
    [31, { // Unidirectional (client -> server)
        // A user asking to end their rent of a home at its kiosk; answered by rentHomeResultSignal.
        signalType: "terminateRentSignal",
        minClientToServerSendInterval: 500, // This is necessary because this signal may cost a DB transaction each time it gets sent.
        decode: (bufferState: BufferState) => TerminateRentSignal.decode(bufferState),
    }],
    [32, { // Unidirectional (client -> server)
        // Client tells the server how far to each side its user sees, out of which nobody hears them (see
        // HelperBehaviorUtil.pickListener).
        signalType: "userViewSignal",
        minClientToServerSendInterval: 0, // never throttled: a dropped last one would leave the server with an older view.
        decode: (bufferState: BufferState) => UserViewSignal.decode(bufferState),
    }],
    [33, { // Unidirectional (client <- server)
        // Server has the client's browser keep a cookie: what the user said and did of late (see RecentHistoryCookieUtil).
        signalType: "setCookieSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => SetCookieSignal.decode(bufferState),
    }],
    [34, { // Unidirectional (client -> server)
        // A user asking for a pet of theirs back from its scrap, for dollars.
        signalType: "resurrectPetSignal",
        minClientToServerSendInterval: 500, // This is necessary because this signal may cost a DB transaction each time it gets sent.
        decode: (bufferState: BufferState) => ResurrectPetSignal.decode(bufferState),
    }],
    [35, { // Unidirectional (client <- server)
        // How that ended, after what the scrap now shows and what they hold.
        signalType: "resurrectPetResultSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => ResurrectPetResultSignal.decode(bufferState),
    }],
    [36, { // Unidirectional (client -> server)
        // Client tells the server each step of the tutorial as it begins, to be logged (see ArrivalLogUtil).
        signalType: "tutorialStepSignal",
        minClientToServerSendInterval: 0, // never throttled: a dropped one would leave the log a step short.
        decode: (bufferState: BufferState) => TutorialStepSignal.decode(bufferState),
    }],
    [37, { // Unidirectional (client <- server)
        // Everyone in the game, by room, told to admins alone whenever it changes (see UserMonitorServerUtil).
        signalType: "userMonitorSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => UserMonitorSignal.decode(bufferState),
    }],
    [38, { // Unidirectional (client -> server)
        // Client proposes the faces its user's editing lesson could be given on, or gives the lesson's spot up (see EditLessonSpotServerUtil).
        signalType: "editLessonSpotSignal",
        minClientToServerSendInterval: 0, // never throttled: a dropped one would leave a lesson unanswered, or its spot kept.
        decode: (bufferState: BufferState) => EditLessonSpotSignal.decode(bufferState),
    }],
    [39, { // Unidirectional (client <- server)
        // Which of those faces the server keeps the spot of, if any.
        signalType: "editLessonSpotResultSignal",
        minClientToServerSendInterval: 0, // not used because the client never sends this signal to the server.
        decode: (bufferState: BufferState) => EditLessonSpotResultSignal.decode(bufferState),
    }],
];

const indexToConfig: {[signalTypeIndex: number]: SignalTypeConfig} = {};
const typeToIndex: {[signalType: string]: number} = {};

signalTypeConfigPairs.forEach(pair => {
    if (pair[0] < 0 || pair[0] > 255)
        throw new Error(`Signal type index is outside of its valid range (${pair[0]})`);
    indexToConfig[pair[0]] = pair[1];
    typeToIndex[pair[1].signalType] = pair[0];
});

const SignalTypeConfigMap =
{
    getConfigByType: (signalType: string): SignalTypeConfig =>
    {
        const signalTypeIndex = SignalTypeConfigMap.getIndexByType(signalType);
        return SignalTypeConfigMap.getConfigByIndex(signalTypeIndex);
    },
    getConfigByIndex: (signalTypeIndex: number): SignalTypeConfig =>
    {
        const config = indexToConfig[signalTypeIndex];
        if (config == undefined)
            console.error(`getConfigByIndex :: Invalid signal type index (signalTypeIndex = ${signalTypeIndex})`);
        return config;
    },
    getIndexByType: (signalType: string): number =>
    {
        const signalTypeIndex = typeToIndex[signalType];
        if (signalTypeIndex == undefined)
            console.error(`getIndexByType :: Invalid signal type (signalType = ${signalType})`);
        return signalTypeIndex;
    },
}

export default SignalTypeConfigMap;
