import App from "../../app";
import SocketsClient from "../../networking/client/socketsClient";
import UserViewSignal from "../../../shared/user/types/userViewSignal";
import { roomChangedObservable, roomResumedObservable, viewDegreesObservable } from "../clientObservables";

// Tells the server how far to each side the user sees, so that nobody out of their view answers them (see
// HelperAgentUtil): with each room, whose connection may be a new one, and as the shape of the window changes. A camera
// page has no user of its own.
const UserViewReportUtil =
{
    install: (): void =>
    {
        if (App.getWatchedUserID().length > 0)
            return;
        roomChangedObservable.addListener("userViewReportUtil", report);
        roomResumedObservable.addListener("userViewReportUtil", report);
        viewDegreesObservable.addListener("userViewReportUtil", degrees => {
            if (degrees != reportedDegrees)
                report();
        });
    },
}

let reportedDegrees: number | undefined = undefined;

function report(): void
{
    reportedDegrees = viewDegreesObservable.peek();
    SocketsClient.emitUserViewSignal(new UserViewSignal(reportedDegrees));
}

export default UserViewReportUtil;
