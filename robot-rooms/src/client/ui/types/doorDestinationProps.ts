export default interface DoorDestinationProps
{
    // Current destination room, or "" if none.
    initialDestinationRoomID: string;
    // Arrival door label in that room, or "" for its default entrance.
    initialDestinationDoorLabel: string;
    // The web page the door leads out of the game to, whatever room it names, or "" if none.
    initialDestinationUrl: string;
    // roomID: "" for none, which leaves the door locked.
    onChooseRoom: (roomID: string) => void;
    onSetDoorLabel: (label: string) => void;
    // url: a web page's address as the door keeps it, or "" for none.
    onSetUrl: (url: string) => void;
}
