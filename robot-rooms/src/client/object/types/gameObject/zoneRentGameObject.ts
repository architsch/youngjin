import LabelGameObject from "./labelGameObject";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import LightSource from "../../components/lightSource";
import SpeechBubble from "../../components/speechBubble";
import LabelText from "../../components/labelText";
import HomeKioskLayoutUtil from "../../util/homeKioskLayoutUtil";
import App from "../../../app";
import HomeRentUtil from "../../../inventory/util/homeRentUtil";
import { ObjectMetadataKey } from "../../../../shared/object/types/objectMetadataKey";
import ZoneRentObjectTypeConfig from "../../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import HomeUtil from "../../../../shared/object/util/homeUtil";

// How often what it says and offers is worked out anew, in seconds: the time left runs, and what another kiosk, a zone or
// the user's dollars change may change it too.
const READING_INTERVAL = 0.25;

// A rent kiosk (see ZoneRentObjectTypeConfig): a label which says how the home it names stands, the same to whoever looks
// at it, glowing in the color for whether somebody rents it, and, to whoever comes near it, a bubble with the button that
// rents the home to them, or those that end and extend their rent of it, with when that rent ends between them (see
// HomeKioskLayoutUtil, HomeRentUtil).
export default class ZoneRentGameObject extends LabelGameObject
{
    private speechBubble: SpeechBubble;
    private lightSource: LightSource;
    private near = false;
    private secondsUntilReading = 0;
    private previewedRented: boolean | undefined; // see previewGlow

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.speechBubble = this.components.speechBubble as SpeechBubble;
        if (!this.speechBubble)
            throw new Error("ZoneRentGameObject requires SpeechBubble component");

        this.lightSource = this.components.lightSource as LightSource;
        if (!this.lightSource)
            throw new Error("ZoneRentGameObject requires LightSource component");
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
        const status = HomeUtil.getStatus(room, this.params);
        this.labelText.setBlocks(HomeKioskLayoutUtil.layOut(status, this.getInnerSize(), LabelText.measureWidth));
        this.glow(this.previewedRented ?? status.renterUserName.length > 0);
        this.speechBubble.showWords(this.near ? HomeRentUtil.getWords(this.params.objectId) : "");
        this.speechBubble.setButtons(this.near ? HomeRentUtil.getButtons(this.params.objectId,
            () => this.speechBubble.playLineEffect("pop")) : []);
    }

    // Glows as if somebody rented its home, or nobody did, whichever is so, until told otherwise (undefined). On this
    // screen alone, for an admin choosing its colors (see ZoneRentEditOptions).
    previewGlow(rented: boolean | undefined): void
    {
        this.previewedRented = rented;
        this.secondsUntilReading = 0;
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

    private glow(rented: boolean): void
    {
        const colorIndex = ZoneRentObjectTypeConfig.util.getColorIndex(this.params, rented);
        if (ZoneRentObjectTypeConfig.util.colorGlow(this.instancedMeshComposer.getParts(), colorIndex))
            this.instancedMeshComposer.redrawParts();
        this.lightSource.setColorIndex(colorIndex);
    }
}
