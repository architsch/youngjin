import Vec2 from "../../../shared/math/types/vec2";
import HomeStatus from "../../../shared/object/types/homeStatus";
import HomeUtil, { HOME_SIGN_WORDS } from "../../../shared/object/util/homeUtil";
import User from "../../../shared/user/types/user";
import LabelTextBlock from "../types/labelTextBlock";
import LabelTextLayoutUtil from "./labelTextLayoutUtil";

// The margin around all a kiosk says, as a share of its board's shorter side, and the gap between two of its rows, as a
// share of the height inside the margins: small, so that the rows read as one notice.
export const MARGIN = 0.09;
export const GAP = 0.02;

// height: its share of the board's height beside the other rows', which its words grow no taller than.
type Row = {text: string, height: number};

const W = HOME_SIGN_WORDS;

// What a rent kiosk says to whoever looks at it (see HomeUtil), and where on its board: rows one under another, each as
// large as its share of the board lets its words be, and only as tall as they are, all of them together in the board's
// middle. Its button is no part of it (see ZoneRentGameObject).
const HomeKioskLayoutUtil =
{
    // boardSize: what the board's frame leaves inside it, in world units. measureWidth: a string's width at a font size of
    // 1 (see LabelTextLayoutUtil).
    layOut: (status: HomeStatus, user: User, now: number, boardSize: Vec2,
        measureWidth: (str: string) => number): LabelTextBlock[] =>
    {
        const rows = getRows(status, user, now);
        const margin = MARGIN * Math.min(boardSize.x, boardSize.y);
        const width = boardSize.x - 2 * margin;
        const height = boardSize.y - 2 * margin;
        const gap = GAP * height;
        const heightPerShare = (height - (rows.length - 1) * gap) / rows.reduce((sum, row) => sum + row.height, 0);
        const heights = rows.map(row => {
            const {lines, fontSize} = LabelTextLayoutUtil.layOut(row.text, width, row.height * heightPerShare, true, 0,
                measureWidth);
            return lines.length * fontSize * LabelTextLayoutUtil.lineSpacing;
        });

        let top = 0.5 * (heights.reduce((sum, rowHeight) => sum + rowHeight, 0) + (rows.length - 1) * gap);
        return rows.map((row, i) => {
            const center = {x: 0, y: top - 0.5 * heights[i]};
            top -= heights[i] + gap;
            return {text: row.text, center, size: {x: width, y: heights[i]}};
        });
    },
}

function getRows(status: HomeStatus, user: User, now: number): Row[]
{
    const {renterUserName, rentEndTime} = status;
    if (renterUserName.length == 0)
        return [{text: status.exists ? W.forRent : W.notForRent, height: 1}];
    if (renterUserName != user.userName)
        return [{text: W.homeOf, height: 2}, {text: renterUserName, height: 3}];
    return [{text: W.yourHome, height: 4}, {text: `Rent ends in ${HomeUtil.describeDuration(rentEndTime - now)}`,
        height: 2}];
}

export default HomeKioskLayoutUtil;
