import PlayerShapeItemUtil from "../../../../shared/inventory/util/playerShapeItemUtil";
import StringUtil from "../../../../shared/math/util/stringUtil";
import { ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../../shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../../shared/user/types/userType";
import { DBVersionMigration } from "./dbVersionMigration";

const DBUserVersionMigration: DBVersionMigration = [
    // v0 -> v1: add playerMetadata; drop totalPlaytimeMs (stale-guest tiers use loginCount alone).
    async (row: any) => {
        row.playerMetadata = {};
        delete row.totalPlaytimeMs;
        return row;
    },
    // v1 -> v2: drop "tutorialStep" and add "singlePlayerMode".
    async (row: any) => {
        row.singlePlayerMode = (row.tutorialStep > 0) ? "" : TUTORIAL_SINGLE_PLAYER_MODE;
        delete row.tutorialStep;
        return row;
    },
    // v2 -> v3: add "ftue" (first-time user experience).
    async (row: any) => {
        row.ftue = "";
        return row;
    },
    // v3 -> v4: drop the stored "id" field (older write-backs stored it), as with rooms
    // (see DBRoomVersionMigration).
    async (row: any) => row,
    // v4 -> v5: add "acquisitionSource" and "funnel". Defaulted, not assigned: analytics writes
    // "funnel" outside DBQuery, so a row may already have one before migrating. Pre-existing accounts
    // get an empty source (unattributed, not "direct").
    async (row: any) => {
        row.acquisitionSource = row.acquisitionSource ?? "";
        row.funnel = row.funnel ?? "";
        return row;
    },
    // v5 -> v6: add "agentKeyHash" and "agentInterests" (AI agents). Nobody before had either.
    async (row: any) => {
        row.agentKeyHash = row.agentKeyHash ?? "";
        row.agentInterests = row.agentInterests ?? "";
        return row;
    },
    // v6 -> v7: add "inventory" and "lastLoginRewardAt", whose wait runs from the user's last visit. Defaulted, not assigned,
    // as with "funnel": DBInventoryUtil writes both outside DBQuery. Shapes now bought stay free to whoever wears one in
    // their saved look (see PlayerShapeItemUtil), read as that look was stored until now: the codec's two characters, then
    // a shape for each part.
    async (row: any) => {
        row.inventory = row.inventory ?? {};
        row.lastLoginRewardAt = row.lastLoginRewardAt ?? row.lastLoginAt ?? 0;
        const look = row.playerMetadata?.[ObjectMetadataKeyEnumMap.InstancedMeshComposition] ?? "";
        ["head", "ear", "hat", "torso", "arm", "bottom"].forEach((part, index) => {
            const itemType = PlayerShapeItemUtil.getItemType(part, StringUtil.convertVisibleASCIIToRawNumber(look, 2 + index, 0));
            if (PlayerShapeItemUtil.getPrice(itemType) != undefined)
                row.inventory[itemType] = 1;
        });
        return row;
    },
    // v7 -> v8: add "welcomeRewardDue", for a guest who has never been in a multiplayer room. Defaulted, not assigned, as
    // with "inventory": DBInventoryUtil writes it outside DBQuery.
    async (row: any) => {
        row.welcomeRewardDue = row.welcomeRewardDue ?? (row.userType == UserTypeEnumMap.Guest && (row.lastRoomID ?? "") == "");
        return row;
    },
    // v8 -> v9: add "chatMemory". Defaulted, not assigned, as with "inventory": DBChatMemoryUtil writes it outside
    // DBQuery.
    async (row: any) => {
        row.chatMemory = row.chatMemory ?? {};
        return row;
    },
    // v9 -> v10: an agent's room is no longer its own, as nobody is given one any more (see DBRoomVersionMigration's
    // v8 -> v9); drop "agentInterests", which only found agents' rooms.
    async (row: any) => {
        if (row.userType == UserTypeEnumMap.Agent)
            row.ownedRoomID = "";
        delete row.agentInterests;
        return row;
    },
    // v10 -> v11: add "homeRent". Nobody before rented a home.
    async (row: any) => {
        row.homeRent = row.homeRent ?? {roomID: "", zoneName: "", rentEndTime: 0};
        return row;
    },
    // v11 -> v12: "homeRent" becomes "homeRents", as a user may rent several homes. One that ended at 0 was none.
    async (row: any) => {
        row.homeRents = (row.homeRent?.rentEndTime > 0) ? [row.homeRent] : [];
        delete row.homeRent;
        return row;
    },
    // v12 -> v13: "ftue" tells what the tutorial has people do too (its letters M to R), which nobody who has been in a
    // multiplayer room is to be shown as a newcomer is. Add "lastRegion", unknown until the next visit.
    async (row: any) => {
        row.lastRegion = row.lastRegion ?? {country: "", city: ""};
        row.ftue = row.ftue ?? "";
        if ((row.lastRoomID ?? "") != "" || (row.funnel ?? "").includes("r"))
            row.ftue += [..."MNOPQR"].filter(element => !row.ftue.includes(element)).join("");
        return row;
    },
    // v13 -> v14: drop "welcomeRewardDue", as a new guest is given no dollars for arriving any more.
    async (row: any) => {
        delete row.welcomeRewardDue;
        return row;
    },
];

export default DBUserVersionMigration;
