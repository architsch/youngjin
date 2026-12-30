import { DBVersionMigration } from "./dbVersionMigration";
import DBUserUtil from "../../util/dbUserUtil";
import LightPaletteVersionMigration from "../../../../shared/math/versionMigration/lightPaletteVersionMigration";
import RoomPrefsVersionMigration from "../../../../shared/room/versionMigration/roomPrefsVersionMigration";
import { ROOM_MARK_WORDS } from "../../../../shared/room/util/roomDescUtil";
import { UserTypeEnumMap } from "../../../../shared/user/types/userType";

// The prefs string's "Light" palette positions: the ambient color, then the head light's (see RoomPrefsUtil).
const LEGACY_PREFS_LIGHT_COLOR_CHAR_INDICES = [0, 1];

// The live server's Main Hub, which was known by its ID before rooms had descriptions.
export const LEGACY_MAIN_HUB_ROOM_ID = "GxgXHxppWFCcVAIZ6DBQ";

// A step that changes what a stored texturePackPath or prefs means needs a RoomFile version too: room
// files carry both, dated only by their own version.
const DBRoomVersionMigration: DBVersionMigration = [
    // v0 -> v1: introduce ownerUserName (denormalized for room listings).
    async (row: any) => {
        let ownerUserName = "";
        if (row.ownerUserID && row.ownerUserID.length > 0)
        {
            const dbUser = await DBUserUtil.findUserById(row.ownerUserID);
            if (dbUser?.userName)
                ownerUserName = dbUser.userName;
        }
        return { ...row, ownerUserName };
    },
    // v1 -> v2: add editors[] (formerly in the retired userRoomStates collection).
    async (row: any) => {
        row.editors = [];
        return row;
    },
    // v2 -> v3: add "roomName" (distinguishes single-player rooms).
    async (row: any) => {
        row.roomName = "";
        return row;
    },
    // v3 -> v4: drop the stored "id" field. The bump alone forces a rewrite, and writes already strip
    // "id" (DBRowIdentityUtil); removing it here would strip it from the returned row.
    async (row: any) => row,
    // v4 -> v5: drop "editors" (permissions are now derived from user and room).
    async (row: any) => {
        delete row.editors;
        return row;
    },
    // v5 -> v6: add "prefs" (atmosphere). "" decodes to the defaults (see RoomPrefsUtil).
    async (row: any) => {
        row.prefs = row.prefs ?? "";
        return row;
    },
    // v6 -> v7: the "Light" palette was cut to a few temperatures and hues, so the ambient and head light
    // colors become the nearest ones left.
    async (row: any) => {
        let prefs: string = row.prefs ?? "";
        for (const charIndex of LEGACY_PREFS_LIGHT_COLOR_CHAR_INDICES)
            prefs = LightPaletteVersionMigration.convertColorChar(prefs, charIndex);
        row.prefs = prefs;
        return row;
    },
    // v7 -> v8: the fog, sky, cloud and ground colors move to the "Atmosphere" palette, each to the color that looks
    // nearest it (as room files do in their version 1).
    async (row: any) => {
        row.prefs = RoomPrefsVersionMigration.convertToAtmospherePalette(row.prefs ?? "");
        return row;
    },
    // v8 -> v9: a room an agent owned is owned by no one (see DBUserVersionMigration's v9 -> v10). One whose owner can't
    // be read keeps its owner, who is checked on their own row anyway (see RoomValidationUtil.userOwnsRoom).
    async (row: any) => {
        if ((row.ownerUserID ?? "").length > 0
            && (await DBUserUtil.findUserById(row.ownerUserID))?.userType == UserTypeEnumMap.Agent)
        {
            row.ownerUserID = "";
            row.ownerUserName = "";
        }
        return row;
    },
    // v9 -> v10: add "roomDesc". Only the Main Hub is known for what it is; the rest are an admin's to describe.
    async (row: any) => {
        row.roomDesc = (row.id == LEGACY_MAIN_HUB_ROOM_ID) ? ROOM_MARK_WORDS.mainHub : "";
        return row;
    },
    // v10 -> v11: the wind is the room's own, and heard, so one stored where nothing falls is stilled (as room files
    // do in their version 3).
    async (row: any) => {
        row.prefs = RoomPrefsVersionMigration.stillWindWhereNothingFalls(row.prefs ?? "");
        return row;
    },
];

export default DBRoomVersionMigration;
