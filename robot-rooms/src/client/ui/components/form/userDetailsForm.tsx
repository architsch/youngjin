import { useEffect, useState } from "react";
import TabBar from "../basic/tabBar";
import IconButton from "../input/iconButton";
import CopyIcon from "../../svg/icons/copyIcon";
import Form from "./form";
import UserAPIClient from "../../../networking/client/userAPIClient";
import UserDetailLine from "../../types/userDetailLine";
import UserDetailsProps from "../../types/userDetailsProps";
import VisitorLogPart from "../../types/visitorLogPart";
import ClipboardUtil from "../../util/clipboardUtil";
import UserDetailsUtil from "../../util/userDetailsUtil";
import VisitorLogWordsUtil from "../../util/visitorLogWordsUtil";

const TABS = ["Profile", "Log"];
const LOADING = "Loading...";

// A user, for an admin to read: what the database holds of them, as it is when the popup opens, and what they did in the
// game of late, asked for again each time a tab is picked. The copy button takes both.
export default function UserDetailsForm({ userID }: UserDetailsProps)
{
    const [tab, setTab] = useState<string>(TABS[0]);
    // The lines of each, or words in their place.
    const [profile, setProfile] = useState<UserDetailLine[] | string>(LOADING);
    const [log, setLog] = useState<VisitorLogPart[][] | string>(LOADING);

    useEffect(() => {
        void UserAPIClient.getDetails(userID).then(({status, data}) => setProfile((status == 200)
            ? UserDetailsUtil.getLines(data.details) : "The user's details couldn't be read."));
    }, [userID]);
    useEffect(() => {
        void UserAPIClient.getLog(userID).then(({status, data}) => setLog((status != 200)
            ? "The user's log couldn't be read." : (data.log.length == 0) ? "No recent activity."
            : data.log.map(VisitorLogWordsUtil.getParts)));
    }, [userID, tab]);

    return <Form id="userDetailsForm">
        <div className="flex flex-row items-center justify-between shrink-0">
            <TabBar id="userDetailsTabs" size="sm" tabNames={TABS} selectedTabName={tab} onSelect={setTab}/>
            <IconButton id="copyUserDetailsButton" icon={<CopyIcon/>} size="sm" disabled={profile == LOADING || log == LOADING}
                onClick={() => void ClipboardUtil.copy(UserDetailsUtil.toText(profile, log), "user's details")}/>
        </div>
        {/* Each tab opens at its top. */}
        <div key={tab} className={panelClassName}>
            {(tab == "Profile")
                ? (typeof profile == "string") ? profile : profile.map(({name, value, depth}, i) =>
                    <div key={i} className="wrap-anywhere" style={{marginLeft: `${1.5 * depth}em`}}>
                        <span className="text-gray-400">{name}: </span>
                        <span className="inline-block align-top text-amber-300">{value}</span>
                    </div>)
                : (typeof log == "string") ? log : log.map((parts, i) =>
                    <div key={i} className="pl-4 -indent-4 pb-1 wrap-anywhere">
                        {parts.map(({text, kind}, j) => <span key={j} className={logPartClassNames[kind]}>{text}</span>)}
                    </div>)}
        </div>
        {/* What the region's source asks for, wherever one is shown (CC BY 4.0, see THIRD-PARTY-NOTICES.md). */}
        <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer"
            className={`yj-text-xs text-gray-400 underline ${(tab == "Profile") ? "pointer-events-auto" : "invisible"}`}>IP Geolocation by DB-IP</a>
    </Form>;
}

// Narrower but on a touch device: the popup then stands at the right (see Popup's align), the user monitor in view beside
// it. select-text overrides the page-wide select-none.
const panelClassName = "w-[70vw] max-w-102.5 pointer-coarse:max-w-160 h-[55vh] min-h-0 p-2 overflow-auto rounded-md yj-surface-concave " +
    "bg-black text-gray-300 text-left yj-text-xs whitespace-pre-wrap select-text pointer-events-auto";

const logPartClassNames: {[kind in VisitorLogPart["kind"]]: string} = {
    time: "text-gray-400",
    joined: "text-green-400",
    exited: "text-rose-400",
    roomChange: "text-cyan-300",
    chat: "text-violet-300",
    reply: "text-blue-400",
    standIn: "text-orange-400",
    room: "text-amber-300",
    roomDesc: "text-teal-300",
    name: "text-fuchsia-300",
    message: "text-white",
    plain: "",
};
