import { FTUEElementCode } from "../../../shared/user/types/ftueElementCode";
import FTUEHintLook from "./ftueHintLook";

// Something shown to whoever hasn't done it yet, once the moment for it comes (see FTUEHintUtil).
export default interface FTUEHint
{
    ftueElementCode: FTUEElementCode; // what it teaches: it never comes up once that is done
    maxSeconds: number; // how long it shows in all, on one page, before it gives up
    once?: boolean; // taken for done as it comes up, so that it does only once ever
    givesWay?: boolean; // waits while any other coach mark is up, none of which waits for it
    getLook: () => FTUEHintLook | undefined; // undefined while the moment for it hasn't come
}
