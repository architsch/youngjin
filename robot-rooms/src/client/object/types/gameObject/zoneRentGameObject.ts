import LabelGameObject from "./labelGameObject";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import SpeechBubble from "../../components/speechBubble";
import LabelText from "../../components/labelText";
import HomeKioskLayoutUtil from "../../util/homeKioskLayoutUtil";
import App from "../../../app";
import HomeRentUtil from "../../../inventory/util/homeRentUtil";
import ServerClockUtil from "../../../system/util/serverClockUtil";
import { ObjectMetadataKey } from "../../../../shared/object/types/objectMetadataKey";
import HomeUtil from "../../../../shared/object/util/homeUtil";

// How often what it says and offers is worked out anew, in seconds: the time left runs, a price goes up with it, and what
// another kiosk, a zone or the user's dollars change may change it too.
const READING_INTERVAL = 0.25;

// A rent kiosk (see ZoneRentObjectTypeConfig): a label which says how the home it names stands, for whoever looks at it,
// and, to whoever comes near it, a bubble with the button that rents the home to them or extends their rent of it, if
// it offers them either (see HomeKioskLayoutUtil, HomeRentUtil).
export default class ZoneRentGameObject extends LabelGameObject
{
    private speechBubble: SpeechBubble;
    private near = false;
    private secondsUntilReading = 0;

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.speechBubble = this.components.speechBubble as SpeechBubble;
        if (!this.speechBubble)
            throw new Error("ZoneRentGameObject requires SpeechBubble component");
    }

    update(deltaTime: number): void
    {
        this.secondsUntilReading -= deltaTime;
        // (Laid out by the label's font, which its spawning loads.)
        if (this.secondsUntilReading > 0 || !this.spawnFinished)
            return;
        this.secondsUntilReading = READING_INTERVAL;

        const room = App.getCurrentRoom();
        if (room == undefined)
            return;
        this.labelText.setBlocks(HomeKioskLayoutUtil.layOut(HomeUtil.getStatus(room, this.params), App.getUser(),
            ServerClockUtil.now(), this.getInnerSize(), LabelText.measureWidth));
        this.speechBubble.setButton(this.near ? HomeRentUtil.getButton(this.params.objectId) : undefined);
    }

    onSetMetadata(key: ObjectMetadataKey, value: string): void
    {
        super.onSetMetadata(key, value);
        this.secondsUntilReading = 0;
    }

    onPlayerProximityStart(): void
    {
        this.near = true;
        this.secondsUntilReading = 0;
    }

    onPlayerProximityEnd(): void
    {
        this.near = false;
        this.secondsUntilReading = 0;
    }

    protected fitTextInsideFrame(): void
    {
        super.fitTextInsideFrame();
        this.secondsUntilReading = 0;
    }
}
