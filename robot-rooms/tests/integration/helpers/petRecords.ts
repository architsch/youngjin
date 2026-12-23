import ObjectIdUtil from "../../../src/shared/object/util/objectIdUtil";
import PetNeedsUtil, { PET_NEEDS_LENGTH } from "../../../src/shared/object/util/petNeedsUtil";
import { PET_ID_LENGTH } from "../../../src/shared/object/util/petRecordUtil";

/**
 * Whether a user's record of their pets (see PetRecordUtil) is laid out as what the game writes into it. A scene in
 * which the game itself lists a pet as someone's needs that (it.skipIf): at another width, what it wrote reads back
 * as nobody's pet, or as another's.
 */

/** Which pets it lists: a pet's id there is as long as its object's (see ObjectIdUtil). */
export const PET_RECORDS_KEEP_IDS = ObjectIdUtil.generateRandomObjectId().length == PET_ID_LENGTH;

/** And who each of them is, read after how it is: that takes the room PetNeedsUtil writes it in. */
export const PET_RECORDS_KEEP_NATURES = PET_RECORDS_KEEP_IDS
    && PetNeedsUtil.encode(PetNeedsUtil.getFresh()).length == PET_NEEDS_LENGTH;
