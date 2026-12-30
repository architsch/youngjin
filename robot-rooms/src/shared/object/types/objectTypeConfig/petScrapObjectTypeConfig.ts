import { PET_BODY_HEIGHT, PET_HITBOX_WIDTH } from "../../../graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import InstancedMeshCompositionPart from "../../../graphics/mesh/composition/types/instancedMeshCompositionPart";
import PetCompositionUtil from "../../../graphics/mesh/composition/util/petCompositionUtil";
import Room from "../../../room/types/room";
import RoomValidationUtil from "../../../room/util/roomValidationUtil";
import { DIR_VEC_BY_NAME, RELIEF_STEP } from "../../../system/sharedConstants";
import User from "../../../user/types/user";
import PetScrapUtil, { PET_REVIVAL_RISE } from "../../util/petScrapUtil";
import AddObjectSignal from "../addObjectSignal";
import { ObjectCategoryEnumMap } from "../objectCategory";
import { ObjectMetadata } from "../objectMetadata";
import SetObjectMetadataSignal from "../setObjectMetadataSignal";
import SetObjectTransformSignal from "../setObjectTransformSignal";
import ObjectTypeConfig from "./objectTypeConfig";

// The circle of light on the floor under one coming back to life: how wide, against its footprint, and how far off the
// floor, clear of the glass of a lamp lying there.
const CIRCLE_SCALE = 3.4;
const CIRCLE_LIFT = 2 * RELIEF_STEP;

// What is left of a pet that ran out of health: its body, dark and as rusty as a pet gets, standing on a floor where it died
// (see PetServerUtil), whatever lies flat there, the way it faced (its Facing) and still under its name (its PetIdentity).
// Only the server leaves one, in a restricted zone too. The room keeps it until the pet's owner brings the pet back from it
// (see PetScrapUtil), they or an admin take it away, there too, or, in a room full of scrap, a newer one takes its place;
// anyone may move it, subject to restricted zones (see ObjectUpdateUtil), and a cannon ball bounces off it. While the pet
// is coming back, light falls on it, and it stays where it is.
const PetScrapObjectTypeConfig =
{
    objectType: "PetScrap",
    persistent: true,
    autoUnload: true,
    category: ObjectCategoryEnumMap.PetScrap,
    attachment: {
        allowedDirections: [DIR_VEC_BY_NAME["+y"]],
        standsOut: true,
        standsOnFlat: true,
    },
    removableInRestrictedZones: true,
    canUserAddObject: (user: User, room: Room, obj: AddObjectSignal) => {
        return false;
    },
    canUserRemoveObject: (user: User, room: Room, obj: AddObjectSignal) => {
        return (obj.sourceUserID == user.id || RoomValidationUtil.userIsAdmin(user)) && !PetScrapUtil.isReviving(obj);
    },
    canUserSetObjectTransform: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectTransformSignal) => {
        // Dragged from floor to floor by a gizmo, which is a placement rather than a motion.
        return signal.ignorePhysics && !PetScrapUtil.isReviving(obj);
    },
    canUserSetObjectMetadata: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectMetadataSignal) => {
        return false;
    },
    components: {
        spawnedByAny: {
            instancedMeshGraphics: {},
            instancedMeshComposer: {
                codecType: InstancedMeshCompositionCodecTypeEnumMap.Pet,
                codecVersion: 0,
                generateDefaultParts: (_obj: AddObjectSignal) => ({params: {}, parts: PetCompositionUtil.buildParts()}),
                deriveParts: (_obj: AddObjectSignal, parts: InstancedMeshCompositionPart[]) => {
                    PetCompositionUtil.poseScrap(parts);
                },
            },
            collider: {
                // A pet's body, laid out as an attached object's is: across its floor, then its height.
                baseHitboxSize: {sizeX: PET_HITBOX_WIDTH, sizeY: PET_HITBOX_WIDTH, sizeZ: PET_BODY_HEIGHT},
                shape: "cylinder",
                bouncesSpheres: true,
                applyHardCollisionToOthers: false,
                outgoingSoftCollisionForceMultiplier: 1,
                outgoingSoftCollisionForceLimit: {x: 1, y: 0, z: 1},
                incomingSoftCollisionForceMultiplier: 0, // it stands where it was left
                maxClimbableHeight: 0,
            },
            // What it says to the pet's owner alone (see PetScrapGameObject).
            speechBubble: {
                yOffset: 0.5 * PET_BODY_HEIGHT,
                checkLineOfSight: true,
                prependUserNameToMessage: false,
            },
            animatedSprite: {
                baseline: {sprite: "holyCircle", widthScale: CIRCLE_SCALE, heightScale: CIRCLE_SCALE,
                    faceOffset: CIRCLE_LIFT},
                getOverride: (metadata: ObjectMetadata) => PetScrapUtil.isReviving({metadata}) ? undefined : {centers: []},
            },
            particleEmitter: {
                baseline: {effect: "petReviving", upright: true, faceOffset: PET_REVIVAL_RISE},
                getOverride: (metadata: ObjectMetadata) => ({rateScale: PetScrapUtil.isReviving({metadata}) ? 1 : 0}),
            },
        },
    },
} satisfies ObjectTypeConfig;

export default PetScrapObjectTypeConfig;
