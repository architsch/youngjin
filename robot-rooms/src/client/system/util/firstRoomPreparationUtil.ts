import App from "../../app";
import AudioManager from "../../audio/audioManager";
import TextureFactory from "../../graphics/factories/textureFactory";
import GraphicsManager from "../../graphics/graphicsManager";
import ParticleSystem from "../../graphics/particle/particleSystem";
import { preloadGenericWorldSpaceGizmos } from "../../graphics/types/gizmo/genericWorldSpaceGizmos";
import TextureUtil from "../../graphics/util/textureUtil";
import HelperPrint from "../../object/components/helpers/npc/helperPrint";
import PetNamePlate from "../../object/components/helpers/pet/petNamePlate";
import LabelText from "../../object/components/labelText";
import DollarBillGameObject from "../../object/types/gameObject/dollarBillGameObject";
import MirrorGameObject from "../../object/types/gameObject/mirrorGameObject";
import PictureGameObject from "../../object/types/gameObject/pictureGameObject";
import VoxelGameObject from "../../object/types/gameObject/voxelGameObject";
import PetLineLoadUtil from "../../object/util/petLineLoadUtil";
import ClientVoxelManager from "../../voxel/clientVoxelManager";
import { texturePackURLObservable } from "../clientObservables";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import { DEFAULT_TEXTURE_PACK_PATH } from "../../../shared/system/sharedConstants";

// Gets ready what any room needs while the user's first is still on its way, which takes the server a second or more.
// No room's load waits for this: it makes whatever is left by itself (see App).
const FirstRoomPreparationUtil =
{
    start: (): void =>
    {
        void download();
        void makeGraphics();
    },
}

// The texture pack most rooms use comes first, since a room's load waits for its pack, unlike for the rest.
async function download(): Promise<void>
{
    try
    {
        await ClientVoxelManager.applyVoxelTexturePack(DEFAULT_TEXTURE_PACK_PATH);
    }
    catch
    {
        console.warn("FirstRoomPreparationUtil :: The default texture pack failed to load, and is left to a room that uses it");
    }

    // A camera page is never heard, and plays no pets, which chat in what is fetched here.
    if (App.getWatchedUserID().length > 0)
        return;
    // An admin's page has an alarm, the doorbell (see AudioTriggerUtil).
    AudioManager.load(App.getEnv().assets_url, RoomValidationUtil.userIsAdmin(App.getUser()));
    await PetLineLoadUtil.load(App.getEnv().assets_url);
}

// What rooms are drawn with, a step to a frame, so that the connection is answered in between.
const GRAPHICS_STEPS: (() => void | Promise<unknown>)[] = [
    () => GraphicsManager.initialize(),
    () => VoxelGameObject.preload(),
    compileShaders,
    () => ParticleSystem.load(),
    () => TextureUtil.precompile(),
    () => Promise.all([PictureGameObject.preload(), MirrorGameObject.preload(), DollarBillGameObject.preload(),
        LabelText.preload(), HelperPrint.preload(), PetNamePlate.preload(), preloadGenericWorldSpaceGizmos()]),
    compileShaders,
    uploadTexturePack,
];

async function makeGraphics(): Promise<void>
{
    try
    {
        for (const step of GRAPHICS_STEPS)
        {
            await nextFrameShown();
            if (App.getCurrentRoom() != undefined)
                return;
            await step();
        }
    }
    catch (err)
    {
        console.warn("FirstRoomPreparationUtil :: What rooms are drawn with is left to the room's load:", err);
    }
}

// Only started: the browser compiles them aside while the next step is made.
function compileShaders(): void
{
    GraphicsManager.precompileSceneShaders().catch(err =>
        console.warn("FirstRoomPreparationUtil :: Failed to compile the shaders ahead:", err));
}

// To the GPU, once it has come: the first frame would stall on it.
async function uploadTexturePack(): Promise<void>
{
    const texture = await TextureFactory.loadStaticImageTexture(texturePackURLObservable.peek());
    if (App.getCurrentRoom() == undefined) // (A room that came meanwhile may have let it go for its own.)
        GraphicsManager.getGameRenderer().initTexture(texture);
}

// A hidden page has no next frame, nor, unless it is an admin's, a connection yet (see AwayDisconnectUtil).
function nextFrameShown(): Promise<void>
{
    return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

export default FirstRoomPreparationUtil;
