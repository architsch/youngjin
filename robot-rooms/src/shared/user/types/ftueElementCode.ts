export type FTUEElementCode = number;

// Codes are positions in the stored character mapping (see FTUEElementUtil), so they're permanent; retired
// codes leave a gap.
export const FTUEElementCodeEnumMap: Record<string, number> =
{
    CustomizePlayer: 0, // retired: the button it stood for gave way to the one that starts edit mode
    _NOT_USED_: 1,
    EnterMyRoom: 2,
    MyRoomSettings: 3,
    AddCanvas: 4, // retired: Showing a coach mark for this feels annoying
    ChangeCanvasImage: 5, // retired: Showing a coach mark for this feels annoying
    ChangeCanvasFrame: 6, // retired: Showing a coach mark for this feels annoying
    EnterHub: 7, // retired: entering a hub shows no welcome popup
    // Told how to walk and build, by the tutorial's lessons or a helper (see HelperBehaviorUtil.getBasics), so that no
    // helper tells them again. No coach mark.
    Basics: 8,
    EnterEditMode: 9,
    OwnIdentity: 10,
    // Sent a line of chat by the Enter key, or been told that it does. Told only once.
    SendByEnterKey: 11,
    // What the tutorial has people do, each recorded as they do it, there or anywhere else. Whoever comes to a multiplayer
    // room without having done one is shown how (see FTUEHintUtil).
    Move: 12, // walked or turned their player
    Talk: 13, // said something to someone in front of them
    TurnEditCamera: 14,
    AddBlock: 15,
    RemoveBlock: 16,
    ExitEditMode: 17,
    // Pressed OK on the house rules, which every user is shown once (see HouseRulesUtil). No coach mark.
    HouseRules: 18,
}