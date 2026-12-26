import { ObjectCategory, ObjectCategoryEnumMap } from "../types/objectCategory";
import ObjectCategoryConfig from "../types/objectCategoryConfig";

// Every category a room can hold, and what it may hold of it. A category with no cap is one a room
// holds no collection of; listing it anyway is what makes the omission a decision.
const configByCategory: {[category: string]: ObjectCategoryConfig} =
{
    // The grid is one object, and nobody may add another.
    [ObjectCategoryEnumMap.Voxel]: {pluralDisplayName: "blocks"},
    // Sizes the mesh instance pools (see InstancedMeshCapacityBuilder); also the room balancer's cap
    // (see RoomPickerUtil).
    [ObjectCategoryEnumMap.Player]: {maxCountPerRoom: 64, pluralDisplayName: "players"},
    // Canvases and props together: enough to build shelves, aisles and machine fronts out of many images, and no
    // more than the picture atlas they share always shows, each image drawn smaller if need be (see
    // PictureGameObject). Also sizes the mesh instance pools (see InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.Picture]: {maxCountPerRoom: 256, pluralDisplayName: "canvases and props"},
    // Sizes the shared mesh instance pools (see InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.Door]: {maxCountPerRoom: 32, pluralDisplayName: "doors"},
    // Bounded by the mesh pool, propagation cost, clutter and stored size (the block map itself doesn't
    // scale with lamp count).
    [ObjectCategoryEnumMap.Lamp]: {maxCountPerRoom: 128, pluralDisplayName: "lamps"},
    // With the doors and the rent kiosks, as many labels as the label atlas always has room for, even all at their
    // largest (see LabelText).
    [ObjectCategoryEnumMap.Label]: {maxCountPerRoom: 16, pluralDisplayName: "labels"},
    // Characters a room's script plays, counted apart from the players it admits. Sizes the mesh instance pools
    // they share with them (see InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.Npc]: {maxCountPerRoom: 16, pluralDisplayName: "NPCs"},
    // As many as can still be told apart by their outlines (see VolumeGameObject).
    [ObjectCategoryEnumMap.Volume]: {maxCountPerRoom: 32, pluralDisplayName: "volumes"},
    // No more than the particle ring holds the winds of, all in view at their longest (see ParticleSystem).
    [ObjectCategoryEnumMap.Fan]: {maxCountPerRoom: 32, pluralDisplayName: "fans"},
    // One reflection is drawn a frame, into the one render target (see MirrorReflectionUtil). Also sizes the glass's
    // mesh and the frames' share of the shared mesh pools (see InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.Mirror]: {maxCountPerRoom: 1, pluralDisplayName: "mirrors"},
    // What lies about a room to be collected at once, kept by its saves but no part of what is built (see
    // ObjectTypeConfigMap.isStoredWithRoom): the few the room brings by itself (see DOLLAR_BILL_SPAWN_CAP), and those
    // cannon balls leave behind. Also sizes the bills' mesh (see DollarBillGameObject).
    [ObjectCategoryEnumMap.Collectible]: {maxCountPerRoom: 16, pluralDisplayName: "dollar bills"},
    // As many as a room has room to dodge the balls of. Also sizes the meshes they are composed of (see
    // InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.Cannon]: {maxCountPerRoom: 16, pluralDisplayName: "cannons"},
    // More than a room's cannons keep in the air at once, each firing its next before its last has flown out of
    // sight. Kept by the room's saves as bills are. Also sizes the balls' mesh (see InstancedMeshCapacityBuilder).
    [ObjectCategoryEnumMap.CannonBall]: {maxCountPerRoom: 32, pluralDisplayName: "cannon balls"},
    // The pets that follow their owners in: several owners' worth, each up to MAX_PETS_PER_USER, shared equally among
    // the owners in the room when there are more (see PetShareUtil). One that finds the room, or its owner's share of it,
    // full waits outside (see PetDriverUtil). Sizes the meshes pets are composed of (see InstancedMeshCapacityBuilder),
    // as the two below do, and the atlas their names are printed in (see PetNamePlate).
    [ObjectCategoryEnumMap.Pet]: {maxCountPerRoom: 64, pluralDisplayName: "pets"},
    // The pets an admin leaves with a room, which the server plays while anyone is there (see PetPlayUtil). Their cost
    // to it grows faster than their number, as they set one another off and each fright or fight plans a new way.
    [ObjectCategoryEnumMap.ServerPet]: {maxCountPerRoom: 32, pluralDisplayName: "pets"},
    // What is left of pets that died there. Past this many, the oldest makes way for the next (see PetServerUtil).
    [ObjectCategoryEnumMap.PetScrap]: {maxCountPerRoom: 16, pluralDisplayName: "pet scraps"},
    // A kiosk for each home a room rents out, and no room is meant to have many. They share the label atlas with the doors
    // and the labels (see LabelText).
    [ObjectCategoryEnumMap.ZoneRent]: {maxCountPerRoom: 8, pluralDisplayName: "rent kiosks"},
}

const ObjectCategoryConfigMap =
{
    getConfig: (category: ObjectCategory): ObjectCategoryConfig =>
    {
        const config = configByCategory[category];
        if (config == undefined)
            throw new Error(`getConfig :: Invalid object category (category = ${category})`);
        return config;
    },
    // For the code that is sized by a cap (a mesh pool, the room balancer) rather than checking one.
    getMaxCountPerRoom: (category: ObjectCategory): number =>
    {
        const maxCountPerRoom = ObjectCategoryConfigMap.getConfig(category).maxCountPerRoom;
        if (maxCountPerRoom == undefined)
            throw new Error(`getMaxCountPerRoom :: Object category has no cap (category = ${category})`);
        return maxCountPerRoom;
    },
}

export default ObjectCategoryConfigMap;
