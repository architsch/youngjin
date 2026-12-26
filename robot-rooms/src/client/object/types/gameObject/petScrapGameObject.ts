import * as THREE from "three";
import GameObject from "./gameObject";
import InstancedMeshComposer from "../../components/instancedMeshComposer";
import InstancedMeshGraphics from "../../components/instancedMeshGraphics";
import SpeechBubble from "../../components/speechBubble";
import PetNamePlate from "../../components/helpers/pet/petNamePlate";
import ObjectPoseUtil from "../../util/objectPoseUtil";
import AudioManager from "../../../audio/audioManager";
import SpatialAudioVoice from "../../../audio/types/spatialAudioVoice";
import PetRevivalSoundUtil, { PET_REVIVAL_FADE_SECONDS, PET_REVIVAL_SOUND_RANGE,
    PET_REVIVAL_VOLUME } from "../../../audio/util/petRevivalSoundUtil";
import PetResurrectionUtil from "../../../inventory/util/petResurrectionUtil";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../../shared/object/types/objectMetadataKey";
import NpcFacingUtil from "../../../../shared/object/util/npcFacingUtil";
import PetScrapUtil, { PET_REVIVAL_RISE } from "../../../../shared/object/util/petScrapUtil";
import { PET_DEFAULT_WIDTH_SCALE } from "../../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";

const LISTENER_KEY = "petScrapGameObject";
// How often what it says is worked out anew, in seconds: the user's pets and dollars, which it goes by, change.
const READING_INTERVAL = 0.25;
// While its pet is coming back to life it rises off the floor (see PET_REVIVAL_RISE) over so many seconds, and sways there
// by this much, once in so many.
const RISE_SECONDS = 2.5;
const SWAY_HEIGHT = 0.035;
const SWAY_SECONDS = 2;

// What is left of a pet (see PetScrapObjectTypeConfig). Its transform is an attached object's: on the floor, facing up
// out of it. Its body is a pet's, built upright about its own middle, so it is posed apart from that transform, as an
// NPC's is: stood on the floor, facing the way the pet faced as it died (its Facing). To the pet's owner alone it says
// how to have the pet back (see PetResurrectionUtil), and as that comes back to life, it hangs in the air, to a choir (see
// PetRevivalSoundUtil).
export default class PetScrapGameObject extends GameObject
{
    private body: THREE.Object3D = new THREE.Object3D();
    private instancedMeshComposer: InstancedMeshComposer;
    private speechBubble: SpeechBubble;
    private namePlate: PetNamePlate;
    private secondsUntilReading = 0;
    private reviving: boolean;
    private revivingSeconds = 0;
    private ceremony: SpatialAudioVoice | undefined;

    constructor(params: AddObjectSignal)
    {
        super(params);

        this.instancedMeshComposer = this.components.instancedMeshComposer as InstancedMeshComposer;
        this.speechBubble = this.components.speechBubble as SpeechBubble;
        if (!this.instancedMeshComposer || !this.speechBubble)
            throw new Error("PetScrapGameObject requires InstancedMeshComposer and SpeechBubble components");

        // What draws the body, and what is printed on it, hangs from the pose (see GameObject.bodyObj), as wide as a pet
        // is drawn by default.
        this.obj.add(this.body);
        this.body.add(this.visualObj);
        this.body.scale.x = PET_DEFAULT_WIDTH_SCALE;
        this.poseBody();
        this.namePlate = new PetNamePlate(this, this.components.instancedMeshGraphics as InstancedMeshGraphics, true);
        // What is printed on the body goes where the body is drawn, each time that is (see PetGameObject).
        this.instancedMeshComposer.instancesPlacedObservable.addListener(LISTENER_KEY, () => this.namePlate.place());
        this.reviving = PetScrapUtil.isReviving(params);
    }

    async onSpawn(): Promise<void>
    {
        await super.onSpawn();
        await this.namePlate.load();
    }

    async onDespawn(): Promise<void>
    {
        this.instancedMeshComposer.instancesPlacedObservable.removeListener(LISTENER_KEY);
        this.namePlate.dispose();
        this.ceremony?.stop(PET_REVIVAL_FADE_SECONDS);
        await super.onDespawn();
    }

    update(deltaTime: number): void
    {
        this.secondsUntilReading -= deltaTime;
        if (this.secondsUntilReading <= 0)
        {
            this.secondsUntilReading = READING_INTERVAL;
            this.speechBubble.setButtons(PetResurrectionUtil.getButtons(this.params));
        }
        this.hang(deltaTime);
        if (this.reviving && this.ceremony == undefined)
        {
            this.ceremony = AudioManager.playPhraseAt(PetRevivalSoundUtil.composeCeremony(),
                PetRevivalSoundUtil.getSource(this.position), {volume: PET_REVIVAL_VOLUME, range: PET_REVIVAL_SOUND_RANGE});
        }
    }

    onSetMetadata(key: ObjectMetadataKey, value: string): void
    {
        super.onSetMetadata(key, value);
        this.reviving = PetScrapUtil.isReviving(this.params);
        this.secondsUntilReading = 0;
    }

    onTransformChanged(resized: boolean)
    {
        this.poseBody();
        super.onTransformChanged(resized);
    }

    forEachOwnedInstance(visit: (instancedMeshId: string, instanceId: number) => void)
    {
        this.namePlate.forEachInstance(visit);
    }

    private poseBody()
    {
        const facing = NpcFacingUtil.decode(this.params.metadata[ObjectMetadataKeyEnumMap.Facing]?.str ?? "") ?? 0;
        ObjectPoseUtil.poseNpcBody(this.body, this.obj, this.params, NpcFacingUtil.getDir(facing));
    }

    private hang(deltaTime: number): void
    {
        this.revivingSeconds = this.reviving ? this.revivingSeconds + deltaTime : 0;
        const risen = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, this.revivingSeconds / RISE_SECONDS));
        const height = risen
            * (PET_REVIVAL_RISE + SWAY_HEIGHT * Math.sin(2 * Math.PI * this.revivingSeconds / SWAY_SECONDS));
        if (height == this.visualObj.position.y)
            return;
        this.visualObj.position.y = height;
        this.notifyTransformChanged();
    }
}
