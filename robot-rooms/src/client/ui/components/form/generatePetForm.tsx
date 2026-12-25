import { ReactNode, useState } from "react";
import Button from "../input/button";
import CompactIconButton from "../input/compactIconButton";
import DropdownInput from "../input/dropdownInput";
import LevelSliderInput from "../input/levelSliderInput";
import PaletteColorInput from "../input/paletteColorInput";
import StepperInput from "../input/stepperInput";
import TextInput from "../input/textInput";
import PetPreview from "../basic/petPreview";
import PriceTag from "../basic/priceTag";
import Spacer from "../basic/spacer";
import Text from "../basic/text";
import Form from "./form";
import QuestionMarkIcon from "../../svg/icons/questionMarkIcon";
import EditPetProps from "../../types/editPetProps";
import GeneratePetProps from "../../types/generatePetProps";
import PetEditUtil from "../../util/petEditUtil";
import PetGenerationUtil, { PET_FIXED_ENERGY_LABELS, PET_FIXED_HEALTH_LABELS, PET_TRAIT_NAMES,
    PET_ZODIAC_OPTIONS } from "../../util/petGenerationUtil";
import PopupUtil from "../../util/popupUtil";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS, PET_NAME_MAX_LENGTH,
    PET_TRAIT_LEVEL_LABELS } from "../../../../shared/object/util/petIdentityUtil";
import PetShownStateUtil, { PET_BATTERY_LEVELS } from "../../../../shared/object/util/petShownStateUtil";
import PetZodiacUtil from "../../../../shared/object/util/petZodiacUtil";
import { PET_PRICE_DOLLARS } from "../../../../shared/system/sharedConstants";

// What a pet is generated with (see PetGenerationUtil): its name, its color and how much of each trait it has (drawn as
// the form opens, for them to change), and, for an admin, whose pets stay with the room, the health and the charge it is
// kept at (full, unless they pick less) and the sign it is born under (drawn likewise, as everyone's is, and shown to
// nobody else), with a chart of how the signs take to one another. A picture shows the pet as it will look. Given a
// pet in the place of a face, the form starts from who that pet is, and makes it who the form then says instead (see
// PetEditUtil).
export default function GeneratePetForm(props: GeneratePetProps | EditPetProps)
{
    const editing = "pet" in props;
    const before = editing ? PetIdentityUtil.getObjectIdentity(props.pet.gameObject.params) : undefined;
    const [name, setName] = useState<string>(before?.name ?? "");
    const [colorIndex, setColorIndex] = useState<number>(() => before?.colorIndex ?? PetGenerationUtil.pickColorIndex());
    const [traitLevels, setTraitLevels] = useState<number[]>(() => before ? PetIdentityUtil.getTraitLevels(before.traits)
        : PetGenerationUtil.pickTraitLevels());
    const [fixedHealthIndex, setFixedHealthIndex] = useState<number>(before ? Math.max(0, before.fixedHealthLevel - 1)
        : PET_FIXED_HEALTH_LABELS.length - 1);
    const [fixedEnergyIndex, setFixedEnergyIndex] = useState<number>(before ? Math.max(0, before.fixedEnergyLevel - 1)
        : PET_FIXED_ENERGY_LABELS.length - 1);
    const [zodiac, setZodiac] = useState<number>(() => before?.traits.zodiac ?? PetZodiacUtil.pick());

    const keptByRoom = editing || PetGenerationUtil.picksFixedNeeds();
    const named = PetIdentityUtil.sanitizeName(name).length > 0;
    const canConfirm = named && (editing ? PetEditUtil.canEdit(props.pet) : PetGenerationUtil.canGenerate(props.selection));
    const confirm = () => {
        if (editing)
            PetEditUtil.save(props.pet, name, traitLevels, fixedHealthIndex, fixedEnergyIndex, colorIndex, zodiac);
        else
        {
            void PetGenerationUtil.generate(props.selection, name, traitLevels, fixedHealthIndex, fixedEnergyIndex, colorIndex,
                zodiac);
        }
    };
    // A setting beside its label, in the column the traits' labels line up in.
    const row = (label: string, control: ReactNode) =>
        <div className="flex flex-row items-center gap-2 w-full">
            <Text content={label} size="sm" additionalClassNames="w-32 shrink-0"/>
            {control}
        </div>;
    const fixedStepper = (id: string, label: string, labels: string[], index: number, setIndex: (index: number) => void) =>
        row(label, <StepperInput id={id} currValue={index} numValues={labels.length} setValue={setIndex} labels={labels}/>);

    return <Form id={editing ? "editPetForm" : "generatePetForm"}>
        {/* The pet as it will look, as rusty and as charged as one a room keeps is kept, beside its name and color. */}
        <div className="flex flex-row items-center gap-3 w-full">
            <PetPreview name={PetIdentityUtil.sanitizeName(name)} colorIndex={colorIndex}
                rust={keptByRoom ? PetShownStateUtil.getRust(PET_FIXED_HEALTHS[fixedHealthIndex]) : 0}
                batteryLevel={keptByRoom ? PetShownStateUtil.getBatteryLevel(PET_FIXED_ENERGIES[fixedEnergyIndex])
                    : PET_BATTERY_LEVELS}
                additionalClassNames="size-26 shrink-0"/>
            <div className="flex flex-col gap-1 flex-1 min-w-0">
                <Text content="Name" size="sm"/>
                <TextInput id="petNameInput" size="sm" placeholder={`Up to ${PET_NAME_MAX_LENGTH} characters`}
                    currValue={name} filterTextInput={PetGenerationUtil.filterName} setTextInput={setName}
                    additionalClassNames="w-full"/>
                <div className="flex flex-row items-center gap-2 mt-1">
                    <Text content="Color" size="sm"/>
                    <PaletteColorInput paletteName={PET_COLOR_PALETTE_NAME} currValue={colorIndex}
                        setColorIndex={setColorIndex}/>
                </div>
            </div>
        </div>
        <Spacer size="sm"/>
        {PET_TRAIT_NAMES.map((traitName, i) => <LevelSliderInput key={traitName} id={`petTrait.${i}`} label={traitName}
            levelLabels={PET_TRAIT_LEVEL_LABELS} currLevel={traitLevels[i]}
            setLevel={level => setTraitLevels(levels => levels.map((old, j) => (j == i) ? level : old))}/>)}
        {keptByRoom && <>
            {fixedStepper("petFixedHealthStepper", "Fixed health", PET_FIXED_HEALTH_LABELS, fixedHealthIndex,
                setFixedHealthIndex)}
            {fixedStepper("petFixedEnergyStepper", "Fixed energy", PET_FIXED_ENERGY_LABELS, fixedEnergyIndex,
                setFixedEnergyIndex)}
            {row("Zodiac sign", <>
                <DropdownInput id="petZodiacInput" options={PET_ZODIAC_OPTIONS} currValue={`${zodiac}`}
                    setValue={value => setZodiac(Number(value))}/>
                <CompactIconButton id="petZodiacHelpButton" icon={<QuestionMarkIcon/>} size="md"
                    onClick={() => PopupUtil.openPopup({popupType: "petZodiac", params: {sign: zodiac}})}/>
            </>)}
        </>}
        <Spacer size="sm"/>
        {/* Changing a pet costs nothing. */}
        <Button id={editing ? "savePetButton" : "generatePetButton"} name={editing ? "Save" : "Generate"} size="md"
            color="green" disabled={!canConfirm} onClick={confirm}>
            {!editing && <PriceTag dollars={PET_PRICE_DOLLARS} inButton={true}/>}
        </Button>
        <Button id="cancelPetButton" name="Cancel" size="md" onClick={PopupUtil.closePopup}/>
    </Form>;
}
