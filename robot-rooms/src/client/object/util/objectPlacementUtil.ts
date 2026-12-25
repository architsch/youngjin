import VoxelQuadSelection from "../../graphics/types/gizmo/voxelQuadSelection";
import VolumeObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectCategoryConfigMap from "../../../shared/object/maps/objectCategoryConfigMap";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectUpdateUtil from "../../../shared/object/util/objectUpdateUtil";
import ObjectFactory from "../factories/objectFactory";
import ObjectTypeClientConfigMap from "../maps/objectTypeClientConfigMap";
import ClientObjectManager from "../clientObjectManager";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import ObjectScaleUtil from "../../../shared/object/util/objectScaleUtil";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import ObjectSelection from "../../graphics/types/gizmo/objectSelection";
import Vec3 from "../../../shared/math/types/vec3";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import RoomEditUtil from "../../system/util/roomEditUtil";
import { ClientEventType } from "../../system/types/clientEventType";
import DoorObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import { DEFAULT_HOME_RENT_DOLLARS, DIR_VEC_BY_NAME, UNIT_VEC3, VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import QuarterTurnsUtil from "../../../shared/object/util/quarterTurnsUtil";
import PointerCoordUtil from "../../graphics/util/pointerCoordUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import { clientFeatureFlagsObservable, dollarsSpentObservable, objectInstalledObservable,
    voxelQuadSelectionObservable } from "../../system/clientObservables";
import CannonStateUtil from "../../../shared/object/util/cannonStateUtil";
import { DISABLE_AUTO_SELECTION_ON_OBJECT_INSTALLATION,
    SUB_PANELS_BENEATH_SELECTION_TOOLS } from "../../system/clientConstants";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { FeatureFlag } from "../../../shared/system/types/featureFlag";
import { DoorTypeEnumMap } from "../../../shared/object/types/doorType";
import LampObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/lampObjectTypeConfig";
import FanObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import LabelObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/labelObjectTypeConfig";
import CanvasObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import PropObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/propObjectTypeConfig";
import MirrorObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/mirrorObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import ZoneRentStateUtil from "../../../shared/object/util/zoneRentStateUtil";
import { ObjectMetadata } from "../../../shared/object/types/objectMetadata";
import CompositionMetadataUtil from "../../../shared/graphics/mesh/composition/util/compositionMetadataUtil";
import PetIdentity from "../../../shared/object/types/petIdentity";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetBodyUtil from "../../../shared/object/util/petBodyUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import ObjectPriceUtil from "../../../shared/object/util/objectPriceUtil";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import PopupUtil from "../../ui/util/popupUtil";

const canvasTypeIndex = ObjectTypeConfigMap.getIndexByType("Canvas");
const propTypeIndex = ObjectTypeConfigMap.getIndexByType("Prop");
const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");
const lampTypeIndex = ObjectTypeConfigMap.getIndexByType("Lamp");
const labelTypeIndex = ObjectTypeConfigMap.getIndexByType("Label");
const npcTypeIndex = ObjectTypeConfigMap.getIndexByType("Npc");
const volumeTypeIndex = ObjectTypeConfigMap.getIndexByType("Volume");
const fanTypeIndex = ObjectTypeConfigMap.getIndexByType("Fan");
const mirrorTypeIndex = ObjectTypeConfigMap.getIndexByType("Mirror");
const cannonTypeIndex = ObjectTypeConfigMap.getIndexByType("Cannon");
const petTypeIndex = ObjectTypeConfigMap.getIndexByType("Pet");
const serverPetTypeIndex = ObjectTypeConfigMap.getIndexByType("ServerPet");
const zoneRentTypeIndex = ObjectTypeConfigMap.getIndexByType("ZoneRent");

// A pet as good as any, for asking whether one could be generated before it has a name.
const PLACEHOLDER_PET_IDENTITY: PetIdentity = {name: "Pet",
    traits: {dependence: 1, sociability: 1, aggressiveness: 1, bravery: 1, curiosity: 1, zodiac: 0}, fixedHealthLevel: 0,
    fixedEnergyLevel: 0, colorIndex: 0};

// What a new label says, so it shows (and can be clicked) before anything is written on it.
const NEW_LABEL_TEXT = "Label";

// What a new NPC is called until it is named.
const NEW_NPC_NAME = "NPC";

// Adding an object to the face the user has selected (see VoxelQuadPlacementOptions). Each is checked as the server
// will check it (see ObjectUpdateUtil), added locally, then sent (a single-player room has no server to send it to),
// and entered in the history for an undo to take back (see RoomEditUtil).
const ObjectPlacementUtil =
{
    // Whether one of a type attached to faces can be added to the clicked one: at the scale a new one takes there,
    // unless given one.
    canAddObject: (selection: VoxelQuadSelection, objectTypeIndex: number, scale?: Vec3): boolean =>
    {
        return getPlaceableAttachedObjectTransform(selection, objectTypeIndex, scale) !== null;
    },
    canAddVolume: (selection: VoxelQuadSelection): boolean =>
    {
        return getPlaceableVolumeTransform(selection) !== null;
    },
    // Whether the room holds as many of a type as it may, so that no face takes another: what the user is to be told
    // (see openMaxCountPopup), except while a single-player step keeps them from adding anything.
    isBlockedByMaxCount: (objectTypeIndex: number): boolean =>
    {
        const room = App.getCurrentRoom();
        return room != undefined && !clientFeatureFlagsObservable.has(FeatureFlag.DisableManualObjectAddition)
            && ObjectUpdateUtil.isMaxCountReached(room, objectTypeIndex);
    },
    openMaxCountPopup: (objectTypeIndex: number): void =>
    {
        const {category} = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex);
        const {pluralDisplayName} = ObjectCategoryConfigMap.getConfig(category);
        PopupUtil.openPopup({popupType: "notice", params: {
            message: `There are too many ${pluralDisplayName} in this room. Please delete one of them in order to add a new one.`,
        }});
    },
    // Whether a prop showing an image fits near the click, at the size the image pins it to: asked once per size, as
    // images share a handful of them.
    getPropImageFits: (selection: VoxelQuadSelection): (imagePath: string) => boolean =>
    {
        const quarterTurns = getUprightQuarterTurns(selection);
        const fitsBySize = new Map<string, boolean>();
        return (imagePath: string) => {
            const scale = PropObjectTypeConfig.util.getImageScale(imagePath, quarterTurns);
            const size = scale ? `${scale.x},${scale.y}` : "";
            if (!fitsBySize.has(size))
            {
                fitsBySize.set(size, getPlaceableAttachedObjectTransform(selection, propTypeIndex, scale,
                    getPropMetadata(imagePath, quarterTurns)) !== null);
            }
            return fitsBySize.get(size)!;
        };
    },
    // Frameless until its frame is picked, at the size a new canvas takes where it goes (see
    // CanvasObjectTypeConfig) and upright as the user sees it (on a floor or ceiling too).
    tryAddCanvas: async (selection: VoxelQuadSelection, imagePath: string): Promise<void> =>
    {
        await tryAddObject(selection, canvasTypeIndex, {
            [ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(imagePath),
            [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: new EncodableByteString(
                CanvasObjectTypeConfig.util.getFramelessLook()),
            [ObjectMetadataKeyEnumMap.QuarterTurns]: new EncodableByteString(
                QuarterTurnsUtil.encode(getUprightQuarterTurns(selection))),
        });
    },
    // An everyday object at its image's own size, upright as the user sees it (on a floor or ceiling too).
    tryAddProp: async (selection: VoxelQuadSelection, imagePath: string): Promise<void> =>
    {
        const quarterTurns = getUprightQuarterTurns(selection);
        await tryAddObject(selection, propTypeIndex, getPropMetadata(imagePath, quarterTurns),
            PropObjectTypeConfig.util.getImageScale(imagePath, quarterTurns));
    },
    // At the size of the look picked, with default light settings (see LampObjectTypeConfig).
    tryAddLamp: async (selection: VoxelQuadSelection, compositionIndex: number): Promise<void> =>
    {
        await tryAddObject(selection, lampTypeIndex, {
            [ObjectMetadataKeyEnumMap.LightProperties]:
                new EncodableByteString(LampObjectTypeConfig.util.getDefaultLightProperties()),
        }, LampObjectTypeConfig.util.getScale(compositionIndex));
    },
    // With the default wind and color (see FanObjectTypeConfig).
    tryAddFan: async (selection: VoxelQuadSelection): Promise<void> =>
    {
        await tryAddObject(selection, fanTypeIndex, {
            [ObjectMetadataKeyEnumMap.ForceProperties]:
                new EncodableByteString(FanObjectTypeConfig.util.getDefaultForceProperties()),
            [ObjectMetadataKeyEnumMap.FanColor]:
                new EncodableByteString(FanObjectTypeConfig.util.getDefaultColor()),
        });
    },
    // Switched on, with all its balls: the server takes it up from there (see CannonUtil), and its price with it.
    tryAddCannon: async (selection: VoxelQuadSelection): Promise<void> =>
    {
        await tryAddObject(selection, cannonTypeIndex, {
            [ObjectMetadataKeyEnumMap.CannonState]: new EncodableByteString(CannonStateUtil.encodeSwitch(true)),
        });
    },
    tryAddLabel: async (selection: VoxelQuadSelection, compositionIndex: number): Promise<void> =>
    {
        const look = CompositionMetadataUtil.encodeIndexed(compositionIndex,
            LabelObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.codecVersion);
        await tryAddObject(selection, labelTypeIndex, {
            [ObjectMetadataKeyEnumMap.Label]: new EncodableByteString(NEW_LABEL_TEXT),
            [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: new EncodableByteString(look),
        });
    },
    // In the frame picked, a plain mirror, at the size a new one takes where it goes (see MirrorObjectTypeConfig).
    tryAddMirror: async (selection: VoxelQuadSelection, compositionIndex: number): Promise<void> =>
    {
        const look = CompositionMetadataUtil.encodeIndexed(compositionIndex,
            MirrorObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.codecVersion);
        await tryAddObject(selection, mirrorTypeIndex, {
            [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: new EncodableByteString(look),
            [ObjectMetadataKeyEnumMap.MirrorProperties]:
                new EncodableByteString(MirrorObjectTypeConfig.util.getDefaultMirrorProperties()),
        });
    },
    // In the frame picked, and left selected to be told which home it rents out (see ZoneRentEditOptions).
    tryAddZoneRent: async (selection: VoxelQuadSelection, compositionIndex: number): Promise<void> =>
    {
        const look = CompositionMetadataUtil.encodeIndexed(compositionIndex,
            ZoneRentObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.codecVersion);
        const metadata = {
            [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: new EncodableByteString(look),
            [ObjectMetadataKeyEnumMap.ZoneRent]:
                new EncodableByteString(ZoneRentStateUtil.encodeTerms("", DEFAULT_HOME_RENT_DOLLARS)),
        };
        const tr = getPlaceableAttachedObjectTransform(selection, zoneRentTypeIndex, undefined, metadata);
        if (tr != null)
            await addObject(zoneRentTypeIndex, tr, metadata, true);
    },
    // New doors lead nowhere and aren't default entrances until configured.
    tryAddDoor: async (selection: VoxelQuadSelection, compositionIndex: number): Promise<void> =>
    {
        const look = CompositionMetadataUtil.encodeIndexed(compositionIndex,
            DoorObjectTypeConfig.components.spawnedByAny.instancedMeshComposer.codecVersion);
        await tryAddObject(selection, doorTypeIndex, {
            [ObjectMetadataKeyEnumMap.DoorType]: new EncodableByteString(`${DoorTypeEnumMap.CustomEntrance}`),
            [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: new EncodableByteString(look),
        });
    },
    // Standing on the clicked floor, turned to face the user, and left selected to be named and dressed.
    tryAddNpc: async (selection: VoxelQuadSelection): Promise<void> =>
    {
        const metadata = {
            [ObjectMetadataKeyEnumMap.Label]: new EncodableByteString(NEW_NPC_NAME),
            // (Its content's top is the way it faces, which runs away from the user when upright on screen.)
            [ObjectMetadataKeyEnumMap.QuarterTurns]: new EncodableByteString(
                QuarterTurnsUtil.encode(getUprightQuarterTurns(selection) + 2)),
        };
        const tr = getPlaceableAttachedObjectTransform(selection, npcTypeIndex, undefined, metadata);
        if (tr != null)
            await addObject(npcTypeIndex, tr, metadata, true);
    },
    // The one cell the clicked face looks into, and left selected to be resized and named.
    tryAddVolume: async (selection: VoxelQuadSelection): Promise<void> =>
    {
        const tr = getPlaceableVolumeTransform(selection);
        if (tr != null)
            await addObject(volumeTypeIndex, tr, {}, true);
    },
    // Whether the pets the user generates are the room's to keep, at a health and a charge that stay where they are,
    // rather than theirs to take along: an admin's are (see ServerPetObjectTypeConfig).
    generatesRoomPets: (): boolean =>
    {
        return RoomValidationUtil.userIsAdmin(App.getUser());
    },
    getGeneratedPetTypeIndex: (): number =>
    {
        return ObjectPlacementUtil.generatesRoomPets() ? serverPetTypeIndex : petTypeIndex;
    },
    // Whether a pet can be generated standing on the clicked face: a floor's, with room over it.
    canAddPet: (selection: VoxelQuadSelection): boolean =>
    {
        const fixed = ObjectPlacementUtil.generatesRoomPets() ? 1 : 0;
        const identity = {...PLACEHOLDER_PET_IDENTITY, fixedHealthLevel: fixed, fixedEnergyLevel: fixed};
        return getPlaceablePetTransform(selection, getPetMetadata(identity)) !== null;
    },
    // A pet of that name and nature, bought as it is added (see PetServerUtil), standing on the clicked floor and
    // looking at the user. Its object's id, if it was added.
    tryAddPet: async (selection: VoxelQuadSelection, identity: PetIdentity): Promise<string | undefined> =>
    {
        const metadata = getPetMetadata(identity);
        const tr = getPlaceablePetTransform(selection, metadata);
        return (tr == null) ? undefined
            : await addObject(ObjectPlacementUtil.getGeneratedPetTypeIndex(), tr, metadata);
    },
}

// Placement transform for an object attached to the clicked face, or null if its type can't face that way
// or nothing on the face near the click takes it (see ObjectAttachmentUtil.findPlacement). At the scale a new one
// takes, given the scales that find a placement, unless given one; checked with the metadata it will be added with.
function getPlaceableAttachedObjectTransform(selection: VoxelQuadSelection, objectTypeIndex: number,
    scale?: Vec3, metadata: ObjectMetadata = {}): ObjectTransform | null
{
    if (clientFeatureFlagsObservable.has(FeatureFlag.DisableManualObjectAddition))
        return null;

    const room = App.getCurrentRoom();
    if (!room)
        return null;
    const user = App.getUser();

    const {center, dir} = getClickedFace(selection);
    if (!ObjectAttachmentUtil.allowsFacing(objectTypeIndex, dir))
        return null;

    const objectId = ObjectIdUtil.generateRandomObjectId();
    const accepts = (tr: ObjectTransform) => ObjectUpdateUtil.canAddObject(user, room,
        new AddObjectSignal(room.id, user.id, user.userName, objectTypeIndex, objectId, tr, metadata));

    // Doors stand on the storey floor, origin half a footprint up (see DoorObjectTypeConfig), rather than
    // wherever there is room near the click.
    if (objectTypeIndex == doorTypeIndex)
    {
        const doorY = DoorObjectTypeConfig.util.getOriginYOnWall(selection.quadIndex);
        if (doorY == undefined)
            return null;
        const tr = new ObjectTransform({...center, y: doorY}, dir, {...UNIT_VEC3});
        return accepts(tr) ? tr : null;
    }
    const place = (placedScale: Vec3) => ObjectAttachmentUtil.findPlacement(room, objectTypeIndex, center, dir,
        placedScale, accepts);
    return place(scale ?? ObjectScaleUtil.getDefaultScale(objectTypeIndex, fitting => place(fitting) != undefined))
        ?? null;
}

// The clicked face's middle, and the way it faces.
function getClickedFace(selection: VoxelQuadSelection): {center: Vec3, dir: Vec3}
{
    const voxel = selection.voxel;
    const { offsetX, offsetY, offsetZ, dirX, dirY, dirZ } = selection.getTransformDimensions();
    return {
        center: {x: VoxelQueryUtil.getWorldXAtVoxelColCenter(voxel.col) + offsetX, y: offsetY,
            z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(voxel.row) + offsetZ},
        dir: {x: dirX, y: dirY, z: dirZ},
    };
}

async function tryAddObject(selection: VoxelQuadSelection, objectTypeIndex: number,
    metadata: ObjectMetadata, scale?: Vec3)
{
    const tr = getPlaceableAttachedObjectTransform(selection, objectTypeIndex, scale, metadata);
    if (tr != null)
        await addObject(objectTypeIndex, tr, metadata);
}

function getPlaceableVolumeTransform(selection: VoxelQuadSelection): ObjectTransform | null
{
    if (clientFeatureFlagsObservable.has(FeatureFlag.DisableManualObjectAddition))
        return null;

    const room = App.getCurrentRoom();
    if (!room)
        return null;
    const user = App.getUser();

    const {center, dir} = getClickedFace(selection);
    const reach = 0.5 * VOXEL_CELL_SIZE;
    const middle = {x: center.x + reach * dir.x, y: center.y + reach * dir.y, z: center.z + reach * dir.z};
    const tr = VolumeObjectTypeConfig.util.makeTransform(
        {x: middle.x - reach, y: middle.y - reach, z: middle.z - reach},
        {x: middle.x + reach, y: middle.y + reach, z: middle.z + reach});
    return ObjectUpdateUtil.canAddObject(user, room, new AddObjectSignal(room.id, user.id, user.userName,
        volumeTypeIndex, ObjectIdUtil.generateRandomObjectId(), tr)) ? tr : null;
}

// Where a pet generated from the clicked face stands, or null if it can't: only a face that looks up is stood on, and
// the pet's middle is half its height over it. It looks toward the user's own player.
function getPlaceablePetTransform(selection: VoxelQuadSelection, metadata: ObjectMetadata): ObjectTransform | null
{
    if (clientFeatureFlagsObservable.has(FeatureFlag.DisableManualObjectAddition))
        return null;
    const room = App.getCurrentRoom();
    if (!room)
        return null;
    const user = App.getUser();

    const {center, dir} = getClickedFace(selection);
    if (dir.y < 0.5)
        return null;
    const pos = PetBodyUtil.getStandingPos(center);
    const player = ClientObjectManager.getMyPlayer();
    const toward = (player == undefined) ? {x: 0, y: 0, z: 1}
        : {x: player.position.x - pos.x, y: 0, z: player.position.z - pos.z};
    const facing = (Math.hypot(toward.x, toward.z) > 0.01) ? NpcFacingUtil.getDegrees(toward) : 0;
    const tr = new ObjectTransform(pos, PetBodyUtil.getDir(facing), {...UNIT_VEC3});
    return ObjectUpdateUtil.canAddObject(user, room, new AddObjectSignal(room.id, user.id, user.userName,
        ObjectPlacementUtil.getGeneratedPetTypeIndex(), ObjectIdUtil.generateRandomObjectId(), tr, metadata)) ? tr : null;
}

function getPetMetadata(identity: PetIdentity): ObjectMetadata
{
    return {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(identity))};
}

function getPropMetadata(imagePath: string, quarterTurns: number): ObjectMetadata
{
    return {
        [ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(imagePath),
        [ObjectMetadataKeyEnumMap.QuarterTurns]: new EncodableByteString(QuarterTurnsUtil.encode(quarterTurns)),
    };
}

// The turn that shows content upright on the clicked face as the user sees it (see
// QuarterTurnsUtil.pickQuarterTurnsOnScreen).
function getUprightQuarterTurns(selection: VoxelQuadSelection): number
{
    const {center, dir} = getClickedFace(selection);
    return QuarterTurnsUtil.pickQuarterTurnsOnScreen(center, DIR_VEC_BY_NAME["+y"], center, dir,
        PointerCoordUtil.projectPoint);
}

// selectIt: leaves the new object selected whatever its type's panels, for one that is finished by hand. The new
// object's id, if it was added.
async function addObject(objectTypeIndex: number, tr: ObjectTransform, metadata: ObjectMetadata,
    selectIt: boolean = false): Promise<string | undefined>
{
    try {
        const room = App.getCurrentRoom()!;
        const user = App.getUser();
        const objectId = ObjectIdUtil.generateRandomObjectId();
        const signal = new AddObjectSignal(room.id, user.id, user.userName, objectTypeIndex, objectId, tr, metadata);
        const selectionBefore = voxelQuadSelectionObservable.peek();

        // Add the game object locally, and report it to the server if successful.
        const gameObject = ObjectFactory.createServerSideObject(signal);
        const success = await ClientObjectManager.addObject(gameObject);
        if (success)
        {
            if (room.roomType != RoomTypeEnumMap.SinglePlayer)
                SocketsClient.emitAddObjectSignal(signal);
            // What it costs the server takes as it adds it (see ServerObjectManager); the count shows it spent.
            const price = ObjectPriceUtil.getPrice(room, signal);
            if (price > 0)
                dollarsSpentObservable.set(price);
            VoxelQuadSelection.unselect();
            // Complete as added, it leaves the selection on a face near it, to add the next from. With more to pick
            // (only where its panel takes the tools' place), or with no face to take the selection, it is selected
            // instead.
            const installPanel = SUB_PANELS_BENEATH_SELECTION_TOOLS ? undefined
                : ObjectTypeClientConfigMap.getConfigByIndex(objectTypeIndex).selection?.installPanel;
            const leftOnFace = !selectIt && !installPanel && !DISABLE_AUTO_SELECTION_ON_OBJECT_INSTALLATION
                && VoxelQuadSelection.trySelectBestQuadNearby(gameObject.params.transform.pos);
            if (!leftOnFace && ObjectSelection.trySelect(gameObject))
                objectInstalledObservable.set(objectId);
            RoomEditUtil.record(ClientEventType.ManuallyAddedObject, room,
                {redo: [signal], undo: [RoomEditUtil.getUndoSignal(room, signal)], selectionBefore});
            return objectId;
        }
    } catch (err) {
        console.error(`Exception while trying to add an object from a voxelQuad :: Error: ${ErrorUtil.getErrorMessage(err)}`);
    }
    return undefined;
}

export default ObjectPlacementUtil;
