import { useCallback, useEffect, useRef, useState } from "react";
import Button from "../input/button";
import Text from "../basic/text";
import FormTextInput from "../input/formTextInput";
import SearchBar from "../input/searchBar";
import TextInput from "../input/textInput";
import List from "../basic/list";
import App from "../../../app";
import RoomAPIClient from "../../../networking/client/roomAPIClient";
import { RoomTypeEnumMap } from "../../../../shared/room/types/roomType";
import RoomValidationUtil from "../../../../shared/room/util/roomValidationUtil";
import { notificationMessageObservable } from "../../../system/clientObservables";
import { tryStartClientProcess, endClientProcess } from "../../../system/types/clientProcess";
import DestinationRoomRow from "./destinationRoomRow";
import Form from "./form";
import DoorDestinationProps from "../../types/doorDestinationProps";
import DoorDestinationUtil from "../../util/doorDestinationUtil";
import { MESSAGE_LINK_ADDRESS_MAX_LENGTH } from "../../../../shared/system/sharedConstants";
import Spacer from "../basic/spacer";

// Door destination chooser. Lists hubs only (wiring doors into Regular rooms would let strangers into
// private rooms), newest first. Rooms are shown by id and description (hubs have no owner-given name). Also where
// admins open a new hub, and lead the door out of the game instead, to a web page.

const NOT_A_WEB_ADDRESS = `A web page's address starts with https:// and has at most ${MESSAGE_LINK_ADDRESS_MAX_LENGTH} `
    + "characters.";

export default function DestinationChooserForm({ initialDestinationRoomID, initialDestinationDoorLabel,
    initialDestinationUrl, onChooseRoom, onSetDoorLabel, onSetUrl }: DoorDestinationProps)
{
    const currentRoom = App.getCurrentRoom();
    const [hubIDs, setHubIDs] = useState<string[]>([]);
    const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
    // By room id, and kept from one load to the next: a search leaves out rooms that are still named under the list.
    const [roomDescs, setRoomDescs] = useState<{[roomID: string]: string}>(
        currentRoom ? {[currentRoom.id]: currentRoom.roomDesc} : {});
    const [searchText, setSearchText] = useState<string>("");
    // What the rooms listed were searched for, or "" for all of them.
    const [descPhrase, setDescPhrase] = useState<string>("");
    const [destinationRoomID, setDestinationRoomID] = useState<string>(initialDestinationRoomID);
    const [doorLabel, setDoorLabel] = useState<string>(initialDestinationDoorLabel);
    const [destinationUrl, setDestinationUrl] = useState<string>(initialDestinationUrl);
    // The address being typed, which the door takes only once it is set.
    const [typedUrl, setTypedUrl] = useState<string>(initialDestinationUrl);
    const isAdmin = RoomValidationUtil.userIsAdmin(App.getUser());

    const numLoadsRef = useRef<number>(0);
    const loadHubs = useCallback(async (phrase: string) => {
        const loadNumber = ++numLoadsRef.current;
        setDescPhrase(phrase);
        setHubIDs([]);
        setStatus("loading");

        const hubs = await DoorDestinationUtil.loadHubs(phrase);
        // Another search has been made since.
        if (loadNumber != numLoadsRef.current)
            return;
        setStatus(hubs ? "loaded" : "failed");
        if (hubs)
        {
            setHubIDs(hubs.map(({id}) => id));
            setRoomDescs(descs => ({...descs, ...Object.fromEntries(hubs.map(({id, roomDesc}) => [id, roomDesc]))}));
        }
    }, []);

    useEffect(() => { void loadHubs(""); }, [loadHubs]);

    const listAllHubs = useCallback(async () => {
        setSearchText("");
        await loadHubs("");
    }, [loadHubs]);

    // roomID: "" for none.
    const chooseRoom = (roomID: string) => {
        setDestinationRoomID(roomID);
        onChooseRoom(roomID);
    };

    // Opens a hub and shows it in the list, so that a door can be pointed at it straight away.
    const handleCreateHub = useCallback(async () => {
        if (!tryStartClientProcess("hubCreation", 1, 0))
            return;
        try
        {
            const response = await RoomAPIClient.createRoom(RoomTypeEnumMap.Hub);
            if (response.status >= 200 && response.status < 300 && response.data?.roomID)
            {
                notificationMessageObservable.set("New hub created!");
                await listAllHubs();
            }
            else
                notificationMessageObservable.set("Failed to create a hub.");
        }
        finally
        {
            endClientProcess("hubCreation");
        }
    }, [listAllHubs]);

    const applyUrl = () => {
        const url = DoorDestinationUtil.readUrl(typedUrl);
        if (url == undefined)
        {
            notificationMessageObservable.set(NOT_A_WEB_ADDRESS);
            return;
        }
        setTypedUrl(url);
        setDestinationUrl(url);
        onSetUrl(url);
    };

    // A destination that isn't among the hubs (e.g. a removed one, or a Regular room from before hubs-only) comes first
    // for as long as the form is open, so that it can be unselected and selected back.
    const showsUnlistedDestination = status == "loaded" && descPhrase.length == 0
        && initialDestinationRoomID.length > 0 && !hubIDs.includes(initialDestinationRoomID);

    return <Form id="doorDestinationForm">
        <SearchBar
            id="hubSearch"
            placeholder="Search by description"
            currValue={searchText}
            setTextInput={setSearchText}
            clearable={searchText.length > 0 || descPhrase.length > 0}
            onSearch={() => void loadHubs(searchText.trim())}
            onClear={() => void listAllHubs()}
        />
        {/* Of one size whatever it lists, so that the form keeps still through a search. */}
        <List<string>
            items={showsUnlistedDestination ? [initialDestinationRoomID, ...hubIDs] : hubIDs}
            getItemKey={(roomID) => roomID}
            renderItem={(roomID) => <DestinationRoomRow
                roomID={roomID}
                roomDesc={roomDescs[roomID]}
                selected={roomID == destinationRoomID}
                onSelect={() => chooseRoom(roomID)}
                onUnselect={() => chooseRoom("")}
            />}
            loading={status == "loading"}
            emptyMessage={(status == "failed") ? "The rooms couldn't be loaded."
                : (descPhrase.length > 0) ? "No rooms match your search." : "No hubs found."}
            additionalClassNames="h-64 min-h-32 w-140 portrait:w-80 max-w-full"
        />

        {/* Arrival door label; empty = the room's default entrance. */}
        <FormTextInput
            label="Target Door:"
            size="sm"
            placeholder="Label"
            currValue={doorLabel}
            setTextInput={(text: string) => {
                setDoorLabel(text);
                onSetDoorLabel(text);
            }}
        />

        {/* Set by its button or Enter, not as it is typed: half an address is an address too. Set empty, it is
            cleared. */}
        {isAdmin && <div className="flex flex-row items-center gap-1 w-full">
            <Text content="Web Page:" size="sm" additionalClassNames="shrink-0 whitespace-nowrap"/>
            <TextInput id="doorUrlInput" size="sm" placeholder="https://..." currValue={typedUrl}
                setTextInput={setTypedUrl} onEnter={applyUrl} additionalClassNames="flex-1 min-w-0"/>
            <Button id="setDoorUrlButton" name="Set" size="sm" color="green" additionalClassNames="shrink-0"
                onClick={applyUrl}/>
        </div>}
        {/* As wide as the form already is, never widening it: an address is long. */}
        {destinationUrl.length > 0 && <div id="doorUrlNote"
            className="yj-text-xs text-gray-300 w-0 min-w-full text-left wrap-break-word">
            {`This door leads out of the game, to ${destinationUrl}, whatever room is selected.`
                + (isAdmin ? "" : " Only an admin changes that.")}
        </div>}

        <Spacer size="sm"/>
        <hr/>
        <Spacer size="sm"/>

        {/* The room the door is in, so that it can be told apart (and self-pointing doors avoided), and the one it
            leads to. */}
        {[["Current Room", currentRoom?.id ?? ""], ["Destination Room", destinationRoomID]].map(([name, roomID]) =>
            <div key={name} className="yj-text-sm text-gray-300 w-0 min-w-full text-left wrap-break-word">
                {`${name}: `}
                <span className="text-xs text-amber-300">
                    {DoorDestinationUtil.describeRoom(roomID, roomDescs[roomID])}
                </span>
            </div>)}

        {isAdmin && <Button name="Create a New Hub" size="sm"
            color="green" additionalClassNames="shrink-0" onClick={handleCreateHub}/>}
    </Form>;
}
