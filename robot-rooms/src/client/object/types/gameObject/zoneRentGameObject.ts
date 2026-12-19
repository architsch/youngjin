import LabelGameObject from "./labelGameObject";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import SpeechBubble from "../../components/speechBubble";
import LabelText from "../../components/labelText";
import HomeKioskLayoutUtil from "../../util/homeKioskLayoutUtil";
import App from "../../../app";
import HomeRentUtil from "../../../inventory/util/homeRentUtil";
import { ObjectMetadataKey } from "../../../../shared/object/types/objectMetadataKey";
import HomeUtil from "../../../../shared/object/util/homeUtil";

// How often what it says and offers is worked out anew, in seconds: the time left runs, a price goes up with it, and what
// another kiosk, a zone or the user's dollars change may change it too.
const READING_INTERVAL = 0.25;

// A rent kiosk (see ZoneRentObjectTypeConfig): a label which says how the home it names stands, the same to whoever looks
// at it, and, to whoever comes near it, a bubble with the buttons that rent the home to them, or end or extend their rent
// of it, as it offers them, over when that rent ends (see HomeKioskLayoutUtil, HomeRentUtil).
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
        this.labelText.setBlocks(HomeKioskLayoutUtil.layOut(HomeUtil.getStatus(room, this.params), this.getInnerSize(),
            LabelText.measureWidth));
        this.speechBubble.showWords(this.near ? HomeRentUtil.getWords(this.params.objectId) : "");
        this.speechBubble.setButtons(this.near ? HomeRentUtil.getButtons(this.params.objectId) : []);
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
