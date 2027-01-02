import LogUtil from "../../../shared/system/util/logUtil";
import UserCommandSignal from "../../../shared/user/types/userCommandSignal";
import User from "../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import FTUEElementUtil from "../../../shared/user/util/ftueElementUtil";
import EditLessonSpotUtil from "../../../shared/voxel/util/editLessonSpotUtil";
import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import { CHEAT_DOLLARS, TEST_ENV_SEED_PATTERN } from "../../../shared/system/sharedConstants";
import EncodableRaw4ByteNumber from "../../../shared/networking/types/encodableRaw4ByteNumber";
import { IS_DEV_SERVER, IS_PUBLIC_SITE } from "../../system/serverConstants";
import DBInventoryUtil from "../../db/util/dbInventoryUtil";
import DBUserUtil from "../../db/util/dbUserUtil";
import ServerInventoryManager from "../../inventory/serverInventoryManager";
import PetCheatUtil from "../../object/util/petCheatUtil";
import TestEnvUtil from "../../room/util/testEnvUtil";
import UserContext from "../../sockets/types/userContext";

const UserCommandUtil =
{
    onUserCommandSignalReceived: async (ctx: UserContext, params: UserCommandSignal): Promise<void> =>
    {
        const user = ctx.user;
        const words = params.message.split(" ");
        if (words.length == 0)
        {
            LogUtil.log("No user command type specified", {params}, "high", "error");
            return;
        }
        const commandType = words[0];

        switch (commandType)
        {
            case "finishSinglePlayerMode":
                await handleFinishSinglePlayerModeCommand(user, words, params);
                break;
            case "addFTUEElement":
                await handleAddFTUEElement(user, words, params);
                break;
            case "fastForwardDailyRewardClock":
                await handleFastForwardDailyRewardClock(user, params);
                break;
            case "grantCheatDollars":
                handleGrantCheatDollars(ctx, words, params);
                break;
            case "openTestEnv":
                await handleOpenTestEnv(ctx, words, params);
                break;
            case "despawnPets":
                handleDespawnPets(ctx, params);
                break;
            default:
                LogUtil.log("Unknown user command type", {commandType, params}, "high", "error");
                break;
        }
    },
}

async function handleFinishSinglePlayerModeCommand(user: User, words: string[], params: UserCommandSignal): Promise<void>
{
    if (user.singlePlayerMode == "")
    {
        LogUtil.log("SinglePlayerMode is already over", {params}, "high", "error");
        return;
    }
    user.singlePlayerMode = "";
    await DBUserUtil.setSinglePlayerMode(user.id, "");
}

async function handleAddFTUEElement(user: User, words: string[], params: UserCommandSignal): Promise<void>
{
    const element = words[1];
    // One letter per element (see FTUEElementUtil). Letters only: the user record is embedded
    // verbatim in the page.
    if (!element || !/^[A-Za-z]$/.test(element))
    {
        LogUtil.log("FTUE element is not properly specified", {params}, "high", "error");
        return;
    }
    if (user.ftue.includes(element))
    {
        LogUtil.log("FTUE element already exists in the user", {params}, "high", "error");
        return;
    }
    // Update the in-memory user too, or later appends and the duplicate check would use a stale string.
    user.ftue = `${user.ftue}${element}`;
    // The editing lesson ends with this one, and needs its spot no longer.
    if (element == FTUEElementUtil.toChar(FTUEElementCodeEnumMap.ExitEditMode))
        EditLessonSpotUtil.release(user.id);
    await DBUserUtil.setFTUE(user.id, user.ftue);
}

// For testing the daily reward, so an admin's alone, which no agent can be. It comes at the next page load, the reward
// being claimed on arriving (see ServerInventoryManager.welcomeUser).
async function handleFastForwardDailyRewardClock(user: User, params: UserCommandSignal): Promise<void>
{
    if (user.userType != UserTypeEnumMap.Admin)
    {
        LogUtil.log("Only an admin can fast-forward the daily reward clock", {params, userID: user.id}, "high", "error");
        return;
    }
    await DBInventoryUtil.fastForwardLoginRewardClock(user.id);
}

// The cheat code, for testing what dollars buy: a dev server's and staging's alone, for whoever types it there (agents
// have no debug panel). Its word is how many times over CHEAT_DOLLARS it gives (once, given none), never taking the
// count past what InventorySignal can send.
function handleGrantCheatDollars(ctx: UserContext, words: string[], params: UserCommandSignal): void
{
    if (IS_PUBLIC_SITE)
    {
        LogUtil.log("Cheats are not for the live server", {params, userID: ctx.user.id}, "high", "error");
        return;
    }
    const multiplier = (words[1] == undefined) ? 1 : (/^\d+$/.test(words[1]) ? Number(words[1]) : 0);
    const dollars = multiplier * CHEAT_DOLLARS;
    const held = ctx.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0;
    if (multiplier < 1 || held + dollars > EncodableRaw4ByteNumber.MAX_VALUE)
    {
        LogUtil.log("Cheat dollars are not properly specified", {params, userID: ctx.user.id}, "high", "error");
        return;
    }
    ServerInventoryManager.addItem(ctx, InventoryItemTypeEnumMap.Dollar, dollars);
}

// The cheat code for the test room, a dev server's alone, for whoever types it there: the room built anew from the seed
// its word gives, and whoever asks taken into it, among pets and fake players (see TestEnvUtil).
async function handleOpenTestEnv(ctx: UserContext, words: string[], params: UserCommandSignal): Promise<void>
{
    if (!IS_DEV_SERVER)
    {
        LogUtil.log("The test room is a dev server's alone", {params, userID: ctx.user.id}, "high", "error");
        return;
    }
    if (words[1] == undefined || !TEST_ENV_SEED_PATTERN.test(words[1]))
    {
        LogUtil.log("The test room's seed is not properly specified", {params, userID: ctx.user.id}, "high", "error");
        return;
    }
    if (!await TestEnvUtil.open(ctx, Number(words[1])))
        LogUtil.log("The test room couldn't be opened", {params, userID: ctx.user.id}, "high", "error");
}

// The cheat code that takes away all the pets of whoever types it, a dev server's and staging's alone (see PetCheatUtil).
function handleDespawnPets(ctx: UserContext, params: UserCommandSignal): void
{
    if (IS_PUBLIC_SITE)
    {
        LogUtil.log("Cheats are not for the live server", {params, userID: ctx.user.id}, "high", "error");
        return;
    }
    PetCheatUtil.despawn(ctx);
}

export default UserCommandUtil;
