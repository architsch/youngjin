import LampLight from "../../../graphics/light/types/lampLight";
import { InstancedMeshCompositionParams } from "../../../graphics/mesh/composition/types/compositionParams/instancedMeshCompositionParams";
import { InstancedMeshCompositionCodecType } from "../../../graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import InstancedMeshCompositionPart from "../../../graphics/mesh/composition/types/instancedMeshCompositionPart";
import { ColliderConfig } from "../../../physics/types/colliderConfig";
import Transform from "../../../math/types/transform";
import Room from "../../../room/types/room";
import User from "../../../user/types/user";
import { ObjectCategory } from "../objectCategory";
import { ObjectScalingConfig } from "../objectScalingConfig";
import { ObjectAttachmentConfig } from "../objectAttachmentConfig";
import { ObjectForceConfig } from "../objectForceConfig";
import AddObjectSignal from "../addObjectSignal";
import SetObjectMetadataSignal from "../setObjectMetadataSignal";
import SetObjectTransformSignal from "../setObjectTransformSignal";
import { ObjectMetadata } from "../objectMetadata";
import AnimatedSpriteDescriptor from "../../../graphics/particle/types/animatedSpriteDescriptor";
import ParticleEmitterDescriptor from "../../../graphics/particle/types/particleEmitterDescriptor";

export default interface ObjectTypeConfig
{
    objectType: string;
    persistent: boolean;
    autoUnload: boolean; // Whether the client-side object instance (i.e. GameObject) should automatically unload when the room unloads.
    // The kind of thing this type is. The per-room cap belongs to the category, so every type in one
    // spends the same budget (see ObjectCategoryConfigMap).
    category: ObjectCategory;
    // How far this type may be resized. Absent means fixed at the collider's base size.
    scaling?: ObjectScalingConfig;
    // Which voxel faces the type is attached to. Absent means it stands free in the room.
    attachment?: ObjectAttachmentConfig;
    // The push the type gives whatever physics moves in front of its face. Absent means none.
    force?: ObjectForceConfig;
    // Metadata keys its objects are shown with but that the room never keeps (a helper's speech, facing and thinking),
    // which a copy of one leaves out (see RoomEditUtil), as do the room's stored contents and its files (see ObjectGroup).
    // Absent means none.
    shownMetadataKeys?: number[];
    // What adding one costs its user each time, in dollars, which the server takes as it adds it (see
    // ServerObjectManager). Absent means nothing.
    price?: number;
    // What adding this one costs, for a type whose price depends on the object (see ObjectPriceUtil): a pet its user
    // owns already comes in for nothing. Absent means its price.
    getPrice?: (room: Room, obj: AddObjectSignal) => number;
    // Whether the server moves its objects as bodies, by the walking step, as a browser moves what it has a Rigidbody
    // for (see PetServerUtil): what a cannon ball strikes and its blast throws. Absent, it doesn't.
    movedAsBody?: boolean;
    // Whether whoever may remove one may even in a restricted zone kept from them (see ObjectUpdateUtil): for what the
    // server leaves wherever it comes to be, as a pet's scrap. Absent, they may not.
    removableInRestrictedZones?: boolean;
    canUserAddObject: (user: User, room: Room, obj: AddObjectSignal) => boolean,
    canUserRemoveObject: (user: User, room: Room, obj: AddObjectSignal) => boolean,
    canUserSetObjectTransform: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectTransformSignal) => boolean,
    canUserSetObjectMetadata: (user: User, room: Room, obj: AddObjectSignal, signal: SetObjectMetadataSignal) => boolean,
    components: {
        spawnedByAny?: {
            collider?: ColliderConfig,
            instancedMeshGraphics?: {},
            instancedMeshComposer?: {
                codecType: InstancedMeshCompositionCodecType,
                codecVersion: number,
                // Default appearance, derived deterministically from the object (e.g. owner or room) so
                // it matches on every client and session.
                generateDefaultParts: (obj: AddObjectSignal) =>
                    {params: InstancedMeshCompositionParams,
                        parts: InstancedMeshCompositionPart[]},
                // Fills in what the parts take from the object rather than the composition (e.g. a
                // lamp's glow, from its light), after every decode.
                deriveParts?: (obj: AddObjectSignal, parts: InstancedMeshCompositionPart[]) => void,
                // Camera angle of the type's pre-encoded composition thumbnails (see CompositionThumbnailBuilder),
                // in degrees from straight in front of the +Z face: yaw turns right, pitch rises. Isometric if unset.
                thumbnailView?: {yawDeg: number, pitchDeg: number},
            },
            speechBubble?: {
                yOffset: number,
                // Whether it hangs down from there, rather than standing on it as a speaker's words do.
                hangs?: boolean,
                checkLineOfSight: boolean,
                prependUserNameToMessage: boolean,
                // How wide its lines run, in characters, for a type whose messages run long. Narrow if unset. A message
                // too long for a few lines at this width is laid out wider (see SpeechBubble).
                widthInChars?: number,
            },
            // In-world label from the object's "Label" metadata, and a default ink (a "LabelColor" metadata
            // value wins). localTransform is the patch the text is drawn on, relative to the object's
            // transform: the object's scale multiplies it, so the patch grows with a resize. An object
            // that frames its text may narrow it further (see LabelText.setContentSize).
            labelText?: {
                localTransform: Transform,
                defaultFontColorHex: string,
            },
            playerProximityDetector?: {
                maxDist: number,
                // Max angles for "looking at" and "in front of"; <= 0 disables that check.
                maxLookAngle: number,
                maxFaceAngle: number,
                // Line-of-sight check (costs a raycast).
                checkLineOfSight: boolean,
            },
            orbitOccluder?: {},
            // The light it casts, read from the object (e.g. a lamp's, from its metadata).
            lightSource?: {
                getLight: (obj: AddObjectSignal) => LampLight,
            },
            // On every copy, including the owner's own character.
            easingMotion?: {},
            // A persistent animated sprite on the object's face (see AnimatedSprite): what every object of the
            // type shows, and what one object changes of it, from its own metadata.
            animatedSprite?: {
                baseline: AnimatedSpriteDescriptor,
                getOverride?: (metadata: ObjectMetadata) => Partial<AnimatedSpriteDescriptor> | undefined,
            },
            // A stream of particles out of the object's face (see ParticleEmitter), likewise.
            particleEmitter?: {
                baseline: ParticleEmitterDescriptor,
                getOverride?: (metadata: ObjectMetadata) => Partial<ParticleEmitterDescriptor> | undefined,
            },
        },
        spawnedByMe?: {
            playerController?: {},
            periodicTransformEmitter?: {},
            rigidbody?: {},
        },
        spawnedByOther?: {
            periodicTransformReceiver?: {},
        },
    },
    // Type-specific semantics (metadata reading, construction), accessed via the type's own config module
    // (e.g. `DoorObjectTypeConfig.util.getDestinationRoomId(obj)`); `satisfies ObjectTypeConfig` keeps signatures typed.
    util?: {[methodName: string]: (...args: any[]) => any},
}

export type SpawnType = "spawnedByMe" | "spawnedByOther" | "spawnedByAny";