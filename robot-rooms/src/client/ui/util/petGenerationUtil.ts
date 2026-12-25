import App from "../../app";
import VoxelQuadSelection from "../../graphics/types/gizmo/voxelQuadSelection";
import ClientInventoryManager from "../../inventory/clientInventoryManager";
import ObjectPlacementUtil from "../../object/util/objectPlacementUtil";
import ColorUtil from "../../../shared/math/util/colorUtil";
import StringUtil from "../../../shared/math/util/stringUtil";
import PetIdentity from "../../../shared/object/types/petIdentity";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS, PET_NAME_MAX_LENGTH,
    PET_TRAIT_LEVELS } from "../../../shared/object/util/petIdentityUtil";
import PetZodiacUtil, { NUM_ZODIAC_SIGNS } from "../../../shared/object/util/petZodiacUtil";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { PET_PRICE_DOLLARS } from "../../../shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import PopupUtil from "./popupUtil";

// The traits a pet's user sets as they generate it, in the order PetIdentityUtil.getTraitLevels gives them.
export const PET_TRAIT_NAMES = ["Dependence", "Sociability", "Aggressiveness", "Bravery", "Curiosity"];
// The healths an admin's pet can be kept at, as the form names them, in PET_FIXED_HEALTHS' order; and its charges, by
// the cells of its battery indicator each lights, in PET_FIXED_ENERGIES' order.
export const PET_FIXED_HEALTH_LABELS = PET_FIXED_HEALTHS.map(health => `${Math.round(100 * health)}%`);
export const PET_FIXED_ENERGY_LABELS = PET_FIXED_ENERGIES.map((_, i) => `Level ${i + 1}`);
// The signs an admin picks a room's pet's from, each by its number.
export const PET_ZODIAC_OPTIONS = Array.from({length: NUM_ZODIAC_SIGNS},
    (_, sign) => ({value: `${sign}`, label: PetZodiacUtil.getName(sign)}));

// Generating a pet from the face the user has selected (see GeneratePetForm): they name it and set what it is like, pay
// for it, and it stands there.
const PetGenerationUtil =
{
    // Whether pets are offered where the user is: only in a room the server plays.
    isOffered: (): boolean =>
    {
        const room = App.getCurrentRoom();
        return room != undefined && room.roomType != RoomTypeEnumMap.SinglePlayer;
    },
    // Whether the user can generate one on the face: with the dollars it costs, room for it to stand, and room for
    // one more among their own (see PetObjectTypeConfig).
    canGenerate: (selection: VoxelQuadSelection): boolean =>
    {
        return PetGenerationUtil.isOffered() && ClientInventoryManager.getDollarsShown() >= PET_PRICE_DOLLARS
            && ObjectPlacementUtil.canAddPet(selection);
    },
    // A guest has no pet of their own until they sign in (see PetObjectTypeConfig), and is told so wherever they ask
    // for one.
    needsSignIn: (): boolean =>
    {
        return App.getUser().userType == UserTypeEnumMap.Guest;
    },
    // Whether the Pet button does anything on the face: generates one there, or tells a guest to sign in first.
    canOpen: (selection: VoxelQuadSelection): boolean =>
    {
        return PetGenerationUtil.isOffered()
            && (PetGenerationUtil.needsSignIn() || PetGenerationUtil.canGenerate(selection));
    },
    // Whether the user's pets stay with the room, at a health and a charge they pick that never change: an admin's do
    // (see ServerPetObjectTypeConfig).
    picksFixedNeeds: (): boolean =>
    {
        return ObjectPlacementUtil.generatesRoomPets();
    },
    open: (selection: VoxelQuadSelection): void =>
    {
        PopupUtil.openPopup(PetGenerationUtil.needsSignIn()
            ? {popupType: "signInNeeded", params: {message: "You must sign-in to get your own pet"}}
            : {popupType: "generatePet", params: {selection}});
    },
    // The color and the trait levels the form opens with, drawn at random so that pets differ even where their users
    // change nothing.
    pickColorIndex: (): number =>
    {
        return Math.floor(Math.random() * ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME));
    },
    pickTraitLevels: (): number[] =>
    {
        return PET_TRAIT_NAMES.map(() => Math.floor(Math.random() * PET_TRAIT_LEVELS));
    },
    // A name as it is typed: on one line and no longer than a name may be, its spaces left for the words still to come.
    filterName: (typed: string): string =>
    {
        return StringUtil.truncateByCodePoints(typed.replace(/[\s\p{Cc}]+/gu, " ").trimStart(), PET_NAME_MAX_LENGTH);
    },
    // Who a pet is, as the form has it (see GeneratePetForm). traitLevels: as PET_TRAIT_NAMES orders them.
    // fixedHealthIndex and fixedEnergyIndex: which of PET_FIXED_HEALTHS and PET_FIXED_ENERGIES it is kept at, if the
    // room keeps it. colorIndex: its body's, in PET_COLOR_PALETTE_NAME's palette. zodiac: the sign it is born under.
    makeIdentity: (name: string, traitLevels: number[], fixedHealthIndex: number, fixedEnergyIndex: number,
        colorIndex: number, keptByRoom: boolean, zodiac: number): PetIdentity =>
    {
        const [dependence, sociability, aggressiveness, bravery, curiosity] = traitLevels;
        return {name: PetIdentityUtil.sanitizeName(name),
            traits: {dependence, sociability, aggressiveness, bravery, curiosity, zodiac},
            fixedHealthLevel: keptByRoom ? fixedHealthIndex + 1 : 0, fixedEnergyLevel: keptByRoom ? fixedEnergyIndex + 1 : 0,
            colorIndex};
    },
    // What the form holds, as makeIdentity takes it.
    generate: async (selection: VoxelQuadSelection, name: string, traitLevels: number[], fixedHealthIndex: number,
        fixedEnergyIndex: number, colorIndex: number, zodiac: number): Promise<void> =>
    {
        PopupUtil.closePopup();
        await ObjectPlacementUtil.tryAddPet(selection, PetGenerationUtil.makeIdentity(name, traitLevels,
            fixedHealthIndex, fixedEnergyIndex, colorIndex, PetGenerationUtil.picksFixedNeeds(), zodiac));
    },
}

export default PetGenerationUtil;
