import ColorUtil from "../../../shared/math/util/colorUtil";
import Vec3 from "../../../shared/math/types/vec3";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import PetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/petObjectTypeConfig";
import ServerPetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/serverPetObjectTypeConfig";
import PetIdentity from "../../../shared/object/types/petIdentity";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import ObjectObstacleUtil from "../../../shared/object/util/objectObstacleUtil";
import PetBodyUtil, { PET_WALKER } from "../../../shared/object/util/petBodyUtil";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS,
    PET_TRAIT_LEVELS } from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import { MAX_PETS_PER_USER } from "../../../shared/object/util/petRecordUtil";
import PetZodiacUtil from "../../../shared/object/util/petZodiacUtil";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import { UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import VoxelPathUtil from "../../../shared/voxel/util/voxelPathUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerObjectManager from "../serverObjectManager";
import PetServerUtil from "./petServerUtil";

const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(ServerPetObjectTypeConfig.objectType);
// Where the pets go: on the floor whoever asks stands on, so far from them across it, and no nearer one another or any
// other pet than this.
export const PET_CHEAT_NEAREST = 1.5;
export const PET_CHEAT_FARTHEST = 6;
export const PET_CHEAT_APART = 1.4;
const SAME_FLOOR_HEIGHT = 1;
// What they are called, none of them a name a pet in the room has already: the next one numbered, once all are.
export const PET_CHEAT_NAMES = ["Pixel", "Gizmo", "Sprocket", "Widget", "Noodle", "Pebble", "Bolt", "Zippy", "Biscuit",
    "Nugget", "Waffle", "Mochi", "Tofu", "Pickle", "Peanut", "Button", "Cog", "Dot", "Fizz", "Gadget", "Ziggy", "Bean",
    "Chip", "Comet", "Domino", "Echo", "Flicker", "Hopper", "Jinx", "Kiwi", "Lumen", "Marble", "Nimbus", "Orbit",
    "Pogo", "Quark", "Scooter", "Spark", "Tinker", "Volt", "Wobble", "Yoyo", "Zuzu", "Momo", "Pip", "Taffy", "Rivet",
    "Sprout"];

// The cheat codes for pets, a dev server's and staging's alone (see UserCommandUtil): a bunch of pets of random natures
// put down around whoever asks, for nothing, for trying what pets do among many; and all of theirs taken away again. A
// user's are their own, listed in their record as one they generate is (see PetServerUtil.adopt); an admin's are the
// room's (see ServerPetObjectTypeConfig), kept at a health and a charge of their own, which are random too.
const PetCheatUtil =
{
    // Up to so many, for as many places as are clear for them near whoever asks, and as the room and their record have
    // room for. How many it put down.
    spawn: (ctx: UserContext, count: number): number =>
    {
        const room = getRoomOf(ctx);
        const player = (room == undefined) ? undefined : PetOwnerUtil.findPlayer(room, ctx.user.id);
        if (room == undefined || player == undefined)
            return 0;
        const keptByRoom = RoomValidationUtil.userIsAdmin(ctx.user);
        if (!keptByRoom && !PetServerUtil.canAdopt(ctx))
            return 0;
        const wanted = keptByRoom ? count
            : Math.min(count, MAX_PETS_PER_USER - PetOwnerUtil.getRecords(room, ctx.user.id).length);
        const feet = VoxelPathUtil.feetOf(player.transform.pos);
        const names = new Set(Object.values(room.objectById).filter(obj => PetOwnerUtil.isPet(obj))
            .map(pet => PetIdentityUtil.getObjectIdentity(pet).name.toLowerCase()));
        let spawned = 0;
        for (const spot of findSpots(room, feet, wanted))
        {
            const identity = makeIdentity(keptByRoom, names);
            const facing = NpcFacingUtil.getDegrees({x: feet.x - spot.x, y: 0, z: feet.z - spot.z});
            const pet = new AddObjectSignal(room.id, ctx.user.id, ctx.user.userName,
                keptByRoom ? SERVER_PET_TYPE_INDEX : PET_TYPE_INDEX, ObjectIdUtil.generateUniqueObjectId(room.objectById),
                new ObjectTransform(PetBodyUtil.getStandingPos(spot), PetBodyUtil.getDir(facing), {...UNIT_VEC3}),
                {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(identity))});
            // (As many as the room holds already.)
            if (!ServerObjectManager.addObjectAsServer(room, ctx.user, pet))
                break;
            if (!keptByRoom)
                PetServerUtil.adopt(ctx, room, pet, 0);
            names.add(identity.name.toLowerCase());
            ++spawned;
        }
        return spawned;
    },
    // Every pet of theirs taken away, for nothing: their own, from their record first (so that their browser brings none
    // in again) and then from the room; and an admin's, the room's they generated in it. How many it took away.
    despawn: (ctx: UserContext): number =>
    {
        const room = getRoomOf(ctx);
        if (room == undefined)
            return 0;
        const owned = PetOwnerUtil.getRecords(room, ctx.user.id).map(record => record.petId);
        if (owned.length > 0)
            PetServerUtil.unlist(room, ctx.user.id, owned);
        const inRoom = Object.values(room.objectById).filter(obj => obj.sourceUserID == ctx.user.id
            && (obj.objectTypeIndex == SERVER_PET_TYPE_INDEX || owned.includes(obj.objectId)));
        for (const pet of inRoom)
            ServerObjectManager.removeObjectAsServer(room, ctx.user, new RemoveObjectSignal(room.id, pet.objectId));
        return owned.length + inRoom.filter(pet => pet.objectTypeIndex == SERVER_PET_TYPE_INDEX).length;
    },
}

// The multiplayer room the user is in, which a single-player user has none of on the server.
function getRoomOf(ctx: UserContext): Room | undefined
{
    const room = ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[ctx.user.id]]?.room;
    return (room == undefined || room.roomType == RoomTypeEnumMap.SinglePlayer) ? undefined : room;
}

// Up to so many places for a pet to stand, at random: on the floor where someone's feet are, that a pet gets to from
// there, a little way off them, clear, and apart from every pet.
function findSpots(room: Room, feet: Vec3, count: number): Vec3[]
{
    const voxels = room.voxelGrid.voxels;
    const isOpen = ObjectObstacleUtil.getClearance(room.objectById);
    const start = VoxelPathUtil.findStandingVertexNear(voxels, feet, 1, isOpen, PET_WALKER);
    if (start == undefined || count < 1)
        return [];
    const reach = VoxelPathUtil.findReach(voxels, start, PET_CHEAT_FARTHEST + PET_CHEAT_APART, undefined, isOpen, PET_WALKER);
    const places = reach.vertices.map(VoxelPathUtil.toWorld).filter(place => {
        const across = Math.hypot(place.x - feet.x, place.z - feet.z);
        return Math.abs(place.y - feet.y) <= SAME_FLOOR_HEIGHT && across >= PET_CHEAT_NEAREST
            && across <= PET_CHEAT_FARTHEST && PetBodyUtil.isClear(room, PetBodyUtil.getStandingPos(place));
    });
    // (Shuffled, so that they stand about at random.)
    for (let i = places.length - 1; i > 0; --i)
    {
        const j = Math.floor(Math.random() * (i + 1));
        [places[i], places[j]] = [places[j], places[i]];
    }
    const taken = Object.values(room.objectById).filter(obj => PetOwnerUtil.isPet(obj))
        .map(pet => PetBodyUtil.getFeet(pet.transform.pos));
    const spots: Vec3[] = [];
    for (const place of places)
    {
        if (spots.length >= count)
            break;
        if (taken.every(at => Math.abs(at.y - place.y) > SAME_FLOOR_HEIGHT
            || Math.hypot(at.x - place.x, at.z - place.z) >= PET_CHEAT_APART))
        {
            spots.push(place);
            taken.push(place);
        }
    }
    return spots;
}

// Who a pet is, all of it at random: its name (one no pet in the room has, by the names taken, in lower case), its
// traits, its sign and its color; and, for one a room keeps, the health and the charge it is kept at.
function makeIdentity(keptByRoom: boolean, taken: Set<string>): PetIdentity
{
    const pick = (count: number) => Math.floor(Math.random() * count);
    const level = () => pick(PET_TRAIT_LEVELS);
    const free = PET_CHEAT_NAMES.filter(name => !taken.has(name.toLowerCase()));
    let name: string | undefined = free[pick(free.length)];
    const base = PET_CHEAT_NAMES[pick(PET_CHEAT_NAMES.length)];
    for (let n = 2; name == undefined; ++n)
        name = taken.has(`${base} ${n}`.toLowerCase()) ? undefined : `${base} ${n}`;
    return {name, colorIndex: pick(ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME)),
        fixedHealthLevel: keptByRoom ? 1 + pick(PET_FIXED_HEALTHS.length) : 0,
        fixedEnergyLevel: keptByRoom ? 1 + pick(PET_FIXED_ENERGIES.length) : 0,
        traits: {dependence: level(), sociability: level(), aggressiveness: level(), bravery: level(), curiosity: level(),
            zodiac: PetZodiacUtil.pick()}};
}

export default PetCheatUtil;
