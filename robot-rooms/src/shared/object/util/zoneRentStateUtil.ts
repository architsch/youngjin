import NumUtil from "../../math/util/numUtil";
import StringUtil from "../../math/util/stringUtil";
import { DEFAULT_HOME_RENT_DOLLARS, MAX_HOME_RENT_DOLLARS, MIN_HOME_RENT_DOLLARS, OBJECT_NAME_MAX_LENGTH,
    OBJECT_USER_NAME_MAX_LENGTH } from "../../system/sharedConstants";
import AddObjectSignal from "../types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import ZoneRentState from "../types/zoneRentState";

// The stored text's lines: its terms, an admin's to set, then its rent, the server's. No name holds a line break.
// Never reorder; append only (missing lines default).
const FEE_LINE_INDEX = 0;
const ZONE_NAME_LINE_INDEX = 1;
const RENT_END_LINE_INDEX = 2;
const RENTER_LINE_INDEX = 3;
const PAID_FEE_LINE_INDEX = 4;
const NUM_TERMS_LINES = RENT_END_LINE_INDEX;
const LINE_SEPARATOR = "\n";

// Encodes and decodes what a rent kiosk keeps. Decoding is total, so any string (including "") is a valid value: by
// default a kiosk that rents out no home. A value sets its terms (the fee and the home), its rent (who rents it, until
// when, and at what fee) or both, and leaves what it doesn't say as it was (see merge).
const ZoneRentStateUtil =
{
    decode: (value: string): ZoneRentState =>
    {
        const lines = value.split(LINE_SEPARATOR);
        const renterUserName = StringUtil.truncateByCodePoints(lines[RENTER_LINE_INDEX] ?? "",
            OBJECT_USER_NAME_MAX_LENGTH);
        const rentEndTime = parseInt(lines[RENT_END_LINE_INDEX] ?? "");
        const rented = renterUserName.length > 0 && rentEndTime > 0;
        const monthlyFee = ZoneRentStateUtil.toMonthlyFee(parseFloat(lines[FEE_LINE_INDEX]));
        // A rent that doesn't say what it was paid at was paid at what the kiosk asks.
        const paidFee = parseFloat(lines[PAID_FEE_LINE_INDEX] ?? "");
        return {
            zoneName: StringUtil.toOneLine(lines[ZONE_NAME_LINE_INDEX] ?? "", OBJECT_NAME_MAX_LENGTH),
            monthlyFee,
            renterUserName: rented ? renterUserName : "",
            rentEndTime: rented ? rentEndTime : 0,
            paidFee: !rented ? 0 : Number.isNaN(paidFee) ? monthlyFee : ZoneRentStateUtil.toMonthlyFee(paidFee),
        };
    },
    // The value that sets all of it.
    encode: (state: ZoneRentState): string =>
    {
        return ZoneRentStateUtil.encodeTerms(state.zoneName, state.monthlyFee) + LINE_SEPARATOR
            + encodeRentLines(state.renterUserName, state.rentEndTime, state.paidFee);
    },
    // The value that sets its terms alone, which is all a user may set (see ZoneRentObjectTypeConfig).
    encodeTerms: (zoneName: string, monthlyFee: number): string =>
    {
        return [`${ZoneRentStateUtil.toMonthlyFee(monthlyFee)}`,
            StringUtil.toOneLine(zoneName, OBJECT_NAME_MAX_LENGTH)].join(LINE_SEPARATOR);
    },
    // The value that sets its rent alone: none, for nobody or no time.
    encodeRent: (renterUserName: string, rentEndTime: number, paidFee: number): string =>
    {
        return LINE_SEPARATOR.repeat(NUM_TERMS_LINES) + encodeRentLines(renterUserName, rentEndTime, paidFee);
    },
    isTerms: (value: string): boolean =>
    {
        return value.split(LINE_SEPARATOR).length <= NUM_TERMS_LINES;
    },
    // What a value set under the key leaves stored, given what the kiosk holds there (nothing, as it is added). So an
    // admin's edit of the terms never undoes a rent the server has just told of, nor the other way around.
    merge: (rawValue: string, currentValue?: string): string =>
    {
        const lines = rawValue.split(LINE_SEPARATOR);
        const given = ZoneRentStateUtil.decode(rawValue);
        const current = ZoneRentStateUtil.decode(currentValue ?? "");
        const terms = (lines[FEE_LINE_INDEX].length > 0) ? given : current;
        const rent = ((lines[RENT_END_LINE_INDEX] ?? "").length > 0) ? given : current;
        return ZoneRentStateUtil.encode({zoneName: terms.zoneName, monthlyFee: terms.monthlyFee,
            renterUserName: rent.renterUserName, rentEndTime: rent.rentEndTime, paidFee: rent.paidFee});
    },
    // The nearest fee an admin may ask, in whole dollars, any fraction dropped. What is no number at all gives the default.
    toMonthlyFee: (dollars: number): number =>
    {
        return Number.isNaN(dollars) ? DEFAULT_HOME_RENT_DOLLARS
            : Math.trunc(NumUtil.clampInRange(dollars, MIN_HOME_RENT_DOLLARS, MAX_HOME_RENT_DOLLARS));
    },
    getObjectState: (obj: AddObjectSignal): ZoneRentState =>
    {
        return ZoneRentStateUtil.decode(obj.metadata[ObjectMetadataKeyEnumMap.ZoneRent]?.str ?? "");
    },
}

function encodeRentLines(renterUserName: string, rentEndTime: number, paidFee: number): string
{
    const rented = renterUserName.length > 0 && rentEndTime > 0;
    return (rented ? [`${Math.trunc(rentEndTime)}`, renterUserName, `${ZoneRentStateUtil.toMonthlyFee(paidFee)}`]
        : ["0", "", "0"]).join(LINE_SEPARATOR);
}

export default ZoneRentStateUtil;
