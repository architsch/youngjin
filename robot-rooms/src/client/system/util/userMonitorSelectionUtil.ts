import App from "../../app";
import ClientObjectManager from "../../object/clientObjectManager";
import ObjectSelection from "../../graphics/types/gizmo/objectSelection";
import VoxelQuadSelection from "../../graphics/types/gizmo/voxelQuadSelection";
import WorldSpaceSelectionUtil from "../../graphics/util/worldSpaceSelectionUtil";
import { gameModeObservable, objectSelectionObservable, voxelQuadSelectionObservable } from "../clientObservables";
import GameModeUtil from "./gameModeUtil";
import ReselectionUtil from "./reselectionUtil";

// What was selected last in this stay in edit mode, by any way but the user monitor's.
let latest: VoxelQuadSelection | ObjectSelection | null = null;
// What was so selected before each selection of a player's character, if anything was.
const selectedBefore: WeakMap<VoxelQuadSelection | ObjectSelection, VoxelQuadSelection | ObjectSelection | null> =
    new WeakMap();

// The user monitor's way to the characters in the admin's room, and back from them.
const UserMonitorSelectionUtil =
{
    // Whose character is selected, however it came to be, if anyone's.
    getSelectedUserID: (): string | undefined =>
    {
        const selected = objectSelectionObservable.peek()?.gameObject;
        const userID = selected?.params.sourceUserID;
        return (userID != undefined && ClientObjectManager.getPlayerOfUser(userID) === selected) ? userID : undefined;
    },
    // Selects someone's character, or lets go of it where it is selected already: for what was selected before it, past
    // any others selected here, or for the admin's own where that can't be selected now. Letting go of the admin's own
    // leaves edit mode.
    toggle: (userID: string): void =>
    {
        const selection = objectSelectionObservable.peek();
        if (selection == null || UserMonitorSelectionUtil.getSelectedUserID() != userID)
            UserMonitorSelectionUtil.select(userID);
        else if (userID == App.getUser().id)
            GameModeUtil.exitEditMode();
        else
            goBackFrom(selection);
    },
    // A ghost's character too. False if the page has put up none of theirs.
    select: (userID: string): boolean =>
    {
        const player = ClientObjectManager.getPlayerOfUser(userID);
        if (player == undefined)
            return false;
        const before = latest;
        WorldSpaceSelectionUtil.trySelectManually(() => { GameModeUtil.selectInEditMode(player); return true; });
        latest = before;
        return true;
    },
}

function goBackFrom(selection: ObjectSelection): void
{
    const before = selectedBefore.get(selection);
    const room = App.getCurrentRoom();
    if (before != undefined && room != undefined &&
        WorldSpaceSelectionUtil.trySelectManually(() => ReselectionUtil.trySelect(room, before)))
    {
        // Back at another character, the way back goes on to what was selected before that one, not here again.
        const now = objectSelectionObservable.peek();
        if (now != null)
            selectedBefore.set(now, selectedBefore.get(before) ?? null);
        return;
    }
    const myPlayer = ClientObjectManager.getMyPlayer();
    if (myPlayer != undefined)
        WorldSpaceSelectionUtil.trySelectManually(() => ObjectSelection.trySelect(myPlayer, true));
}

function onSelectionChanged(): void
{
    const selection = voxelQuadSelectionObservable.peek() ?? objectSelectionObservable.peek();
    // One announced again is no new one.
    if (selection == null || selection === latest || selectedBefore.has(selection))
        return;
    if (selection instanceof ObjectSelection && UserMonitorSelectionUtil.getSelectedUserID() != undefined)
    {
        // Never the same character, which would be no way back.
        selectedBefore.set(selection, (latest instanceof ObjectSelection && latest.gameObject === selection.gameObject)
            ? selectedBefore.get(latest) ?? null : latest);
    }
    latest = selection;
}

voxelQuadSelectionObservable.addListener("userMonitorSelectionUtil", onSelectionChanged);
objectSelectionObservable.addListener("userMonitorSelectionUtil", onSelectionChanged);
gameModeObservable.addListener("userMonitorSelectionUtil", () => { latest = null; });

export default UserMonitorSelectionUtil;
