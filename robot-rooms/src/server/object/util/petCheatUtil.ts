import ColorUtil from "../../../shared/math/util/colorUtil";
import Vec3 from "../../../shared/math/types/vec3";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import ServerPetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/serverPetObjectTypeConfig";
import PetIdentity from "../../../shared/object/types/petIdentity";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import DoorEntranceUtil from "../../../shared/object/util/doorEntranceUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import ObjectObstacleUtil from "../../../shared/object/util/objectObstacleUtil";
import PetBodyUtil, { PET_WALKER } from "../../../shared/object/util/petBodyUtil";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS,
    PET_TRAIT_LEVELS } from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import PetRecordUtil, { MAX_PETS_PER_USER } from "../../../shared/object/util/petRecordUtil";
import PetZodiacUtil from "../../../shared/object/util/petZodiacUtil";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import VoxelPathUtil from "../../../shared/voxel/util/voxelPathUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import UserContext from "../../sockets/types/userContext";
import ServerObjectManager from "../serverObjectManager";
import PetServerUtil from "./petServerUtil";

const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(ServerPetObjectTypeConfig.objectType);
// Whom a room's pets are added as: an admin, as in play, whom no restricted zone keeps from adding one.
const AN_ADMIN = new User("", "", UserTypeEnumMap.Admin, "", "");
// Where a room's pets go: on the floor of the place they are put down around, so far from it across the floor, and no
// nearer one another or any other pet than this.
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

// Pets for nothing, of random natures, for trying what pets do among many: a dev server's test room gives them (see
// TestEnvUtil), and a dev server's and staging's cheat code takes all of one's own away again (see UserCommandUtil).
const PetCheatUtil =
{
    // A user's own: listed in their record until it holds so many, while it has room, with none put in the room (see
    // PetServerUtil.list). How many it listed.
    giveOwn: (ctx: UserContext, least: number): number =>
    {
        const room = getRoomOf(ctx);
        if (room == undefined || PetOwnerUtil.findPlayer(room, ctx.user.id) == undefined || !PetServerUtil.canAdopt(ctx))
            return 0;
        const names = getNamesTaken(room);
        const ids: {[objectId: string]: unknown} = {...room.objectById};
        const pets: {petId: string, identity: PetIdentity}[] = [];
        for (let owned = PetOwnerUtil.getRecords(room, ctx.user.id).length;
            owned < least && owned + 1 <= MAX_PETS_PER_USER; ++owned)
        {
            const pet = {petId: ObjectIdUtil.generateUniqueObjectId(ids), identity: makeIdentity(false, names)};
            ids[pet.petId] = pet;
            names.add(pet.identity.name.toLowerCase());
            pets.push(pet);
        }
        if (pets.length > 0)
            PetServerUtil.list(room, ctx.user.id, pets);
        return pets.length;
    },
    // The room's own (see ServerPetObjectTypeConfig): put down around someone standing at that place until it keeps so
    // many, where they have room. How many it put down.
    giveRoom: (room: Room, least: number, at: Vec3): number =>
    {
        const kept = Object.values(room.objectById).filter(obj => obj.objectTypeIndex == SERVER_PET_TYPE_INDEX).length;
        // Whoever has only just come in by a door is still behind it: around where they come out of it, then.
        const feet = VoxelPathUtil.feetOf(DoorEntranceUtil.getWalk(room, at)?.to ?? at);
        const names = getNamesTaken(room);
        let given = 0;
        for (const spot of findSpots(room, feet, least - kept))
        {
            const identity = makeIdentity(true, names);
            const facing = NpcFacingUtil.getDegrees({x: feet.x - spot.x, y: 0, z: feet.z - spot.z});
            const pet = new AddObjectSignal(room.id, "", "", SERVER_PET_TYPE_INDEX,
                ObjectIdUtil.generateUniqueObjectId(room.objectById),
                new ObjectTransform(PetBodyUtil.getStandingPos(spot), PetBodyUtil.getDir(facing), {...UNIT_VEC3}),
                {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(identity))});
            // (As many as the room holds already.)
            if (!ServerObjectManager.addObjectAsServer(room, AN_ADMIN, pet))
                break;
            names.add(identity.name.toLowerCase());
            ++given;
        }
        return given;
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

// The names, in lower case, of every pet in the room and of every pet someone in it owns, in it yet or not.
function getNamesTaken(room: Room): Set<string>
{
    const names = new Set<string>();
    for (const obj of Object.values(room.objectById))
    {
        const identities = PetOwnerUtil.isPet(obj) ? [PetIdentityUtil.getObjectIdentity(obj)]
            : (obj.objectTypeIndex == PLAYER_TYPE_INDEX)
                ? PetRecordUtil.getPlayerRecords(obj).map(record => record.identity) : [];
        identities.forEach(identity => names.add(identity.name.toLowerCase()));
    }
    return names;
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
