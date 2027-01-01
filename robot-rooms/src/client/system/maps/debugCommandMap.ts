import App from "../../app";
import ParticleEffectConfigMap from "../../graphics/particle/maps/particleEffectConfigMap";
import SpriteConfigMap from "../../graphics/particle/maps/spriteConfigMap";
import { PET_DEFAULT_WIDTH_SCALE } from "../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import { CHEAT_DOLLARS } from "../../../shared/system/sharedConstants";
import DebugCommandInfo from "../types/debugCommandInfo";

const offLiveServer = () => !App.isPublicSite();

// Every command DebugCommandUtil and ParticleDebugUtil run, in the order they are listed in.
const commands: DebugCommandInfo[] = [
    {usage: "log", explanation: "Opens the browser's console log."},
    {usage: "ghost on", explanation: "Hides your character from everyone, yourself included."},
    {usage: "ghost off", explanation: "Shows your character again."},
    {usage: "volumes on", explanation: "Shows the room's volumes in edit mode, with the tools that add and edit them."},
    {usage: "volumes off", explanation: "Hides the room's volumes and their tools."},
    {usage: "aas", explanation: "Opens the admin asset settings: the order and categories of the pictures in the choosers."},
    {usage: "new room template", explanation: "Lays out a new room in the room editor."},
    {usage: "restart tutorial", explanation: "Takes you through the tutorial again."},
    {usage: "login**", explanation: "Opens the sign-in window."},
    {usage: "shutdown on", explanation: "Closes the game on this server to everyone but admins."},
    {usage: "shutdown off", explanation: "Opens the game to everyone again."},
    {usage: "fast_forward_daily_reward_clock", explanation: "Makes your daily reward due at the next page load."},
    {usage: "rosebud [N]", explanation: `Gives you $${CHEAT_DOLLARS}, N times over.`,
        getDefaultText: () => "rosebud 1", isAvailable: offLiveServer},
    {usage: "test env [SEED]", explanation: "Builds the test room anew and takes you into it. Without a seed, one is drawn.",
        getDefaultText: () => "test env", isAvailable: App.isDevServer},
    {usage: "pets HEALTH BATTERY [ANGER [HORROR [FATIGUE]]]",
        explanation: "Sets how your pets in the room are, each in percent.",
        getDefaultText: () => "pets 100 100 0 0 0", isAvailable: offLiveServer},
    {usage: "kill pet", explanation: "Leaves one of your pets in the room, at random, a few seconds to live.",
        isAvailable: offLiveServer},
    {usage: "discharge pet", explanation: "Empties the battery of one of your pets in the room, at random.",
        isAvailable: offLiveServer},
    {usage: "despawn pets", explanation: "Takes all of your pets away.", isAvailable: offLiveServer},
    {usage: "petscale NAME WIDTH", explanation: "Draws the pets of that name so wide, in percent, on your screen alone.",
        getDefaultText: () => `petscale ${getPetName()} ${Math.round(100 * PET_DEFAULT_WIDTH_SCALE)}`},
    {usage: "vfx EFFECT", explanation: "Plays a visual effect on the selected block face.",
        getDefaultText: () => `vfx ${ParticleEffectConfigMap.getEffects()[0]}`},
    {usage: "sprite NAME [constant|sine|pulse LOW HIGH FREQUENCY [DUTY]]",
        explanation: "Puts an animated sprite on the selected block face, its rate following that waveform.",
        getDefaultText: () => `sprite ${SpriteConfigMap.getSprites()[0]} constant 1`},
    {usage: "vfx clear", explanation: "Removes the effects and sprites started by \"vfx\" and \"sprite\"."},
    {usage: "show collider", explanation: "Shows the boxes things collide by."},
    {usage: "hide collider", explanation: "Hides the boxes things collide by."},
    {usage: "show dummy-rooms", explanation: "Fills the door destination chooser with made-up rooms, to try its scrolling."},
    {usage: "hide dummy-rooms", explanation: "Takes the made-up rooms out of the door destination chooser."},
    {usage: "show dummy-images", explanation: "Fills the picture choosers with made-up pictures, to try their scrolling."},
    {usage: "hide dummy-images", explanation: "Takes the made-up pictures out of the picture choosers."},
    {usage: "lose context", explanation: "Takes the graphics (WebGL) context away, to try how the game recovers."},
    {usage: "restore context", explanation: "Gives the graphics (WebGL) context back."},
];

// What the debug panel's commands are, for the list of them (see DebugCommandsForm).
const DebugCommandMap =
{
    // Those the server the user is on has.
    getAvailable: (): DebugCommandInfo[] =>
    {
        return commands.filter(command => command.isAvailable?.() ?? true);
    },
}

// A pet's in the room, as the command needs one.
function getPetName(): string
{
    const pet = Object.values(App.getCurrentRoom()?.objectById ?? {}).find(PetOwnerUtil.isPet);
    return (pet == undefined) ? "NAME" : PetIdentityUtil.getObjectIdentity(pet).name;
}

export default DebugCommandMap;
