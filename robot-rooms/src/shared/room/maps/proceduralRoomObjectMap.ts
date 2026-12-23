import ProceduralRoomObjectEntry from "../types/proceduralRoomObjectEntry";
import ProceduralRoomObjectUtil from "../util/proceduralRoomObjectUtil";

// What a procedural room does about each type of object there is (see ObjectTypeConfigMap): every type has its entry
// here, and a test fails on one that has none. A furnished room is gone through in this order twice (see
// ProceduralRoomUtil): for the first of every type, then for the rest of each.
const ProceduralRoomObjectMap: {[objectType: string]: ProceduralRoomObjectEntry} =
{
    Voxel: {absent: "the layout carves the grid itself"},
    Player: {absent: "people bring their own"},
    Door: {count: 3, add: ProceduralRoomObjectUtil.addDoor},
    Mirror: {count: 1, add: ProceduralRoomObjectUtil.addMirror},
    ZoneRent: {count: 1, add: ProceduralRoomObjectUtil.addKiosk},
    Label: {count: 4, add: ProceduralRoomObjectUtil.addLabel},
    Canvas: {count: 40, add: ProceduralRoomObjectUtil.addCanvas},
    Prop: {count: 64, add: ProceduralRoomObjectUtil.addProp},
    Lamp: {count: 32, add: ProceduralRoomObjectUtil.addLamp},
    Fan: {count: 6, add: ProceduralRoomObjectUtil.addFan},
    Cannon: {count: 3, add: ProceduralRoomObjectUtil.addCannon},
    CannonBall: {absent: "cannons fire their own"},
    Npc: {count: 3, add: ProceduralRoomObjectUtil.addNpc},
    ServerPet: {count: 4, add: ProceduralRoomObjectUtil.addRoomPet},
    Pet: {absent: "an owner brings theirs along"},
    PetScrap: {count: 2, add: ProceduralRoomObjectUtil.addPetScrap},
    DollarBill: {absent: "the server drops them as people play"},
    // Last: a restricted zone holds against whatever is added after it.
    Volume: {count: 3, add: ProceduralRoomObjectUtil.addVolume},
};

export default ProceduralRoomObjectMap;
