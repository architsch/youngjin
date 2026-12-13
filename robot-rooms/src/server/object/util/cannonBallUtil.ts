import Vec3 from "../../../shared/math/types/vec3";
import NumUtil from "../../../shared/math/util/numUtil";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import CannonBallObjectTypeConfig, { CANNON_BALL_BLAST_RADIUS,
    CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW } from "../../../shared/object/types/objectTypeConfig/cannonBallObjectTypeConfig";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import CannonBallMotionUtil from "../../../shared/object/util/cannonBallMotionUtil";
import CannonBallStateUtil from "../../../shared/object/util/cannonBallStateUtil";
import CannonBlastUtil from "../../../shared/object/util/cannonBlastUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import PhysicsManager from "../../../shared/physics/physicsManager";
import PhysicsObject from "../../../shared/physics/types/physicsObject";
import PhysicsSphereHit from "../../../shared/physics/types/physicsSphereHit";
import PhysicsSphereUtil from "../../../shared/physics/util/physicsSphereUtil";
import Room from "../../../shared/room/types/room";
import RoomRuntimeMemory from "../../../shared/room/types/roomRuntimeMemory";
import { MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, UNIT_VEC3 } from "../../../shared/system/sharedConstants";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import User from "../../../shared/user/types/user";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import AgentUserContext from "../../agent/types/agentUserContext";
import AgentBodyUtil from "../../agent/util/agentBodyUtil";
import DollarBillUtil from "../../inventory/util/dollarBillUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import ServerLifecycleUtil from "../../system/util/serverLifecycleUtil";
import ServerUserManager from "../../user/serverUserManager";
import PlayerMotionCheckUtil from "../../user/util/playerMotionCheckUtil";
import ServerObjectManager from "../serverObjectManager";
import CannonBallFlight from "../types/cannonBallFlight";
import PetPlayUtil from "./petPlayUtil";

const BALL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(CannonBallObjectTypeConfig.objectType);
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const STATE_KEY = ObjectMetadataKeyEnumMap.CannonState;
// How many times in one step a ball may strike something that doesn't end it, before it rests until the next.
const MAX_STRIKES_PER_STEP = 4;
// The server flies and ends balls of its own accord, for nobody.
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");

// Kept with each room as long as it is loaded, whose unloading forgets it: its balls in the air, by object id.
const roomFlights = new WeakMap<RoomRuntimeMemory, Map<string, CannonBallFlight>>();

// Cannon balls, which cannons fire (see CannonUtil) and the server flies in multiplayer rooms while anyone is there
// (see CannonBallMotionUtil): each straight on until it strikes something, or is far out of the room, where it is
// taken away without a word. Whatever it strikes it bounces off, the faster for it, with two exceptions. On a body (a
// player or a pet) it bursts. On a voxel block, with whatever hangs flat on it, or the room's own floor or ceiling, it
// bursts once it has bounced off as many of those in a row as it may, and leaves a dollar bill. A burst breaks nothing:
// the bodies its blast reaches are thrown, each by whoever moves it (see CannonBlastUtil), and the balls it reaches
// bounce off it. Browsers fly each ball by themselves from what they are told of it: as it is fired, whenever something
// turns it, and that it burst, just before it goes. A room's saves keep its balls as they fly (see
// ObjectTypeConfigMap.isStoredWithRoom).
const CannonBallUtil =
{
    // Every room's balls, as time passes. From SocketsServer's flush, so what they do goes out with it. They keep still
    // once the server starts shutting down, as its last save keeps them.
    stepAll: (seconds: number): void =>
    {
        if (ServerLifecycleUtil.isShuttingDown())
            return;
        for (const memory of Object.values(ServerRoomManager.roomRuntimeMemories))
        {
            try
            {
                if (Object.keys(memory.participantUserNameByID).length > 0)
                    stepRoom(memory, seconds);
            }
            catch (err)
            {
                console.error(`CannonBallUtil.stepAll :: (roomID = ${memory.room.id}) Error: ${ErrorUtil.getErrorMessage(err)}`);
            }
        }
    },
    // Puts a ball in the air at a place, going at a velocity: whether the room had room for one more.
    launch: (room: Room, pos: Vec3, vel: Vec3): boolean =>
    {
        const memory = ServerRoomManager.roomRuntimeMemories[room.id];
        if (memory == undefined)
            return false;
        const flight: CannonBallFlight = {pos: {...pos}, vel: {...vel}, bounces: 0, voxelBouncesInARow: 0};
        // Not one of the server's own ids (see ServerObjectManager.generateNonPersistentObjectId), which start over with
        // each restart that the room's saves keep it through.
        const ball = new AddObjectSignal(room.id, "", "", BALL_TYPE_INDEX, ObjectIdUtil.generateUniqueObjectId(room.objectById),
            getTransform(flight), {[STATE_KEY]: new EncodableByteString(encodeFlight(flight))});
        if (!ServerObjectManager.addObjectAsServer(room, NOBODY, ball))
            return false;
        getFlights(memory).set(ball.objectId, flight);
        return true;
    },
    // Ahead of the shutdown's save, which takes only rooms marked as changed: each room with a ball in the air.
    markRoomsToSave: (): void =>
    {
        for (const memory of Object.values(ServerRoomManager.roomRuntimeMemories))
        {
            if ((roomFlights.get(memory)?.size ?? 0) > 0)
                memory.room.dirty = true;
        }
    },
}

function stepRoom(memory: RoomRuntimeMemory, seconds: number): void
{
    const room = memory.room;
    if (!roomFlights.has(memory) && room.objectGroup.getCategoryCount(CannonBallObjectTypeConfig.category) == 0)
        return;

    const flights = getFlights(memory);
    for (const [objectId, flight] of [...flights])
    {
        const ball = room.objectById[objectId];
        // (One ended by another's burst, or by a room file loaded over the room.)
        if (ball == undefined)
            flights.delete(objectId);
        else if (flights.has(objectId))
            stepBall(room, flights, ball, flight, seconds);
    }
}

// Made as the room is first stepped since it loaded, taking up the balls it was stored with as they flew.
function getFlights(memory: RoomRuntimeMemory): Map<string, CannonBallFlight>
{
    let flights = roomFlights.get(memory);
    if (flights == undefined)
    {
        flights = new Map();
        for (const obj of Object.values(memory.room.objectById))
        {
            if (obj.objectTypeIndex != BALL_TYPE_INDEX)
                continue;
            const {pos, vel, bounces, voxelBouncesInARow} = CannonBallStateUtil.getObjectState(obj);
            flights.set(obj.objectId, {pos, vel, bounces, voxelBouncesInARow});
        }
        roomFlights.set(memory, flights);
    }
    return flights;
}

function stepBall(room: Room, flights: Map<string, CannonBallFlight>, ball: AddObjectSignal, flight: CannonBallFlight,
    seconds: number): void
{
    const velBefore = {...flight.vel};
    const bouncesBefore = flight.bounces;
    const ignoredObjectIds = new Set<string>([ball.objectId]);
    let secondsLeft = seconds;
    for (let strikes = 0; strikes < MAX_STRIKES_PER_STEP && secondsLeft > 0; ++strikes)
    {
        const flown = CannonBallMotionUtil.advance(room.id, flight.pos, flight.vel, secondsLeft, ignoredObjectIds);
        secondsLeft = flown.secondsLeft;
        if (flown.hit == undefined)
            break;
        if (strike(room, flights, ball, flight, flown.hit, ignoredObjectIds))
            return;
    }

    if (CannonBallMotionUtil.isGone(flight.pos))
    {
        end(room, flights, ball);
        return;
    }
    place(room, ball, flight);
    if (!Vector3DUtil.equal(velBefore, flight.vel) || bouncesBefore != flight.bounces)
        tell(room, ball);
}

// What becomes of a ball that has struck something: whether it burst (see CannonBallUtil). Any other ball it struck but
// wasn't closing in on, it flies on through.
function strike(room: Room, flights: Map<string, CannonBallFlight>, ball: AddObjectSignal, flight: CannonBallFlight,
    hit: PhysicsSphereHit, ignoredObjectIds: Set<string>): boolean
{
    const struck = hit.object;
    if (struck != undefined && struck.objectTypeIndex == BALL_TYPE_INDEX)
    {
        if (bounceOffBall(room, flights, flight, struck.objectId))
            noteBounce(room, flight, false);
        else
            ignoredObjectIds.add(struck.objectId);
        return false;
    }
    if (struck != undefined && PhysicsSphereUtil.isBody(PhysicsManager.physicsRooms[room.id], struck))
    {
        burst(room, flights, ball, flight, hit);
        return true;
    }

    const isVoxelHit = struck == undefined || !PhysicsSphereUtil.bounces(struck);
    if (isVoxelHit && flight.voxelBouncesInARow >= CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW)
    {
        burst(room, flights, ball, flight, hit);
        DollarBillUtil.drop(room, flight.pos);
        return true;
    }
    CannonBallMotionUtil.rebound(flight.vel, hit.normal);
    noteBounce(room, flight, isVoxelHit);
    return false;
}

// Turns a ball and another off each other, if they are closing in on each other: whether they were. The other's bounce
// is noted here, and the room told of it at once; this one's, if it isn't bursting, is its step's to note and to tell.
function bounceOffBall(room: Room, flights: Map<string, CannonBallFlight>, flight: CannonBallFlight,
    otherObjectId: string): boolean
{
    const other = flights.get(otherObjectId);
    if (other == undefined || !CannonBallMotionUtil.bounce(flight.pos, flight.vel, other.pos, other.vel))
        return false;
    noteBounce(room, other, false);
    const otherBall = room.objectById[otherObjectId];
    place(room, otherBall, other);
    tell(room, otherBall);
    return true;
}

function noteBounce(room: Room, flight: CannonBallFlight, isVoxelHit: boolean): void
{
    flight.bounces = CannonBallStateUtil.countBounce(flight.bounces);
    flight.voxelBouncesInARow = isVoxelHit ? flight.voxelBouncesInARow + 1 : 0;
    PetPlayUtil.noteBounce(room, flight.pos);
}

// The ball's end where it struck: told ahead of all that follows from it, so that it is what browsers show and sound
// of that. Each body its blast reaches is thrown away from where the ball's middle then is, from where the server has
// the body: the one the ball itself struck, off its side where the two met, which its browser is told, having it
// elsewhere by now.
function burst(room: Room, flights: Map<string, CannonBallFlight>, ball: AddObjectSignal, flight: CannonBallFlight,
    hit: PhysicsSphereHit): void
{
    const physicsRoom = PhysicsManager.physicsRooms[room.id];
    const reached = PhysicsManager.getObjectsReachedBySphere(room.id, hit.contact, CANNON_BALL_BLAST_RADIUS,
        new Set<string>([ball.objectId]));
    for (const object of reached)
        bounceOffBall(room, flights, flight, object.objectId);

    const thrown = reached.filter(object => PhysicsSphereUtil.isBody(physicsRoom, object));
    const headings = thrown.map(object => CannonBlastUtil.getHeading(flight.pos, object.colliderState.hitbox.center));
    const struckIndex = thrown.findIndex(object => object.objectId == hit.object?.objectId);
    const struck = (struckIndex < 0) ? undefined
        : {objectId: thrown[struckIndex].objectId, heading: headings[struckIndex]};
    ball.metadata[STATE_KEY] = new EncodableByteString(CannonBallStateUtil.encode({pos: flight.pos,
        vel: {x: 0, y: 0, z: 0}, exploded: true, hitObjectIds: thrown.map(object => object.objectId), struck, bounces: 0,
        voxelBouncesInARow: 0}));
    tell(room, ball);

    thrown.forEach((object, i) => throwBody(room, object, headings[i]));
    PetPlayUtil.noteBurst(room, flight.pos);
    end(room, flights, ball);
}

// A browser throws the bodies it moves, its own user's player and pets among them, as it is told of the burst (see
// CannonBlastThrowUtil); an agent's, which the server walks, is thrown here, and so is a pet the server plays (see
// PetPlayUtil). A player's moves are believed for a while either way, however far and high they go (see
// PlayerMotionCheckUtil).
function throwBody(room: Room, object: PhysicsObject, heading: number): void
{
    const body = room.objectById[object.objectId];
    if (body == undefined || PetPlayUtil.blast(room, body, CannonBlastUtil.getThrow(heading)))
        return;
    const ctx = ServerUserManager.getSocketUserContext(body.sourceUserID);
    if (ctx == undefined || body.objectTypeIndex != PLAYER_TYPE_INDEX)
        return;
    PlayerMotionCheckUtil.noteBlast(ctx);
    if (ctx instanceof AgentUserContext)
    {
        AgentBodyUtil.push(ctx, CannonBlastUtil.getThrow(heading));
        ctx.inbox.noteThrown();
    }
}

function end(room: Room, flights: Map<string, CannonBallFlight>, ball: AddObjectSignal): void
{
    flights.delete(ball.objectId);
    ServerObjectManager.removeObjectAsServer(room, NOBODY, new RemoveObjectSignal(room.id, ball.objectId));
}

// Keeps what the room holds of a ball where the ball is: its collider, for whatever else flies, and its stored state,
// for a save or a newcomer. Nobody is told: browsers fly it there themselves.
function place(room: Room, ball: AddObjectSignal, flight: CannonBallFlight): void
{
    const transform = getTransform(flight);
    Object.assign(ball.transform.pos, transform.pos);
    Object.assign(ball.transform.dir, transform.dir);
    if (PhysicsManager.hasObject(room.id, ball.objectId))
    {
        PhysicsManager.setObjectTransform(room.id, ball.objectId,
            new ObjectTransform(flight.pos, transform.dir, transform.scale), true);
    }
    ball.metadata[STATE_KEY] = new EncodableByteString(encodeFlight(flight));
}

// Tells the room what a ball's state now is.
function tell(room: Room, ball: AddObjectSignal): void
{
    ServerRoomManager.socketRoomContexts[room.id].multicastSignal("setObjectMetadataSignal",
        new SetObjectMetadataSignal(room.id, ball.objectId, STATE_KEY, ball.metadata[STATE_KEY].str));
}

function encodeFlight(flight: CannonBallFlight): string
{
    return CannonBallStateUtil.encode({pos: flight.pos, vel: flight.vel, exploded: false, hitObjectIds: [],
        bounces: flight.bounces, voxelBouncesInARow: flight.voxelBouncesInARow});
}

// A ball's transform, which holds no place past the room (see ObjectTransform): the nearest in it. It faces the way
// it flies.
function getTransform(flight: CannonBallFlight): ObjectTransform
{
    const {pos, vel} = flight;
    const dir = (Vector3DUtil.lengthSqr(vel) > 0) ? Vector3DUtil.normalize(vel) : {x: 0, y: 0, z: 1};
    return new ObjectTransform({x: NumUtil.clampInRange(pos.x, 0, MAX_ROOM_X), y: NumUtil.clampInRange(pos.y, 0, MAX_ROOM_Y),
        z: NumUtil.clampInRange(pos.z, 0, MAX_ROOM_Z)}, dir, {...UNIT_VEC3});
}

export default CannonBallUtil;
