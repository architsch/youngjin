import { useEffect, useState } from "react";
import Form from "./form";
import UserAPIClient from "../../../networking/client/userAPIClient";
import UserDetailsProps from "../../types/userDetailsProps";
import UserDetailsUtil from "../../util/userDetailsUtil";

// What the database holds of a user, for an admin to read, as it is when the popup opens.
export default function UserDetailsForm({ userID }: UserDetailsProps)
{
    const [details, setDetails] = useState<object | null>(null);
    const [failed, setFailed] = useState<boolean>(false);

    useEffect(() => {
        void UserAPIClient.getDetails(userID).then(({status, data}) => {
            if (status >= 200 && status < 300)
                setDetails(data.details);
            else
                setFailed(true);
        });
    }, [userID]);

    return <Form id="userDetailsForm">
        <div className={panelClassName}>
            {details != null
                ? UserDetailsUtil.getLines(details).map(({name, value, depth}, i) =>
                    <div key={i} className="wrap-anywhere" style={{marginLeft: `${1.5 * depth}em`}}>
                        <span className="text-gray-400">{name}: </span>
                        <span className="inline-block align-top text-amber-300">{value}</span>
                    </div>)
                : failed ? "The user's details couldn't be read." : "Loading..."}
        </div>
        {/* What the region's source asks for, wherever one is shown (CC BY 4.0, see THIRD-PARTY-NOTICES.md). */}
        <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer"
            className="yj-text-xs text-gray-400 underline pointer-events-auto">IP Geolocation by DB-IP</a>
    </Form>;
}

// select-text overrides the page-wide select-none.
const panelClassName = "w-[70vw] max-w-160 h-[55vh] min-h-0 p-2 overflow-auto rounded-md yj-surface-concave " +
    "bg-black text-gray-300 text-left yj-text-xs whitespace-pre-wrap select-text pointer-events-auto";
