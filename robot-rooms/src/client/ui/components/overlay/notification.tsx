import { ReactNode, useEffect, useState } from "react";
import { notificationMessageObservable, roomVisitorsObservable } from "../../../system/clientObservables";
import { NOTIFICATION_DURATION_MS } from "../../../system/clientConstants";

// Brief messages, and an admin's news of who comes into their room and leaves it (see UserMonitorUtil): each stacked on
// top of those still up, and gone after a time of its own.
export default function Notification()
{
    const [notices, setNotices] = useState<{id: number, content: ReactNode}[]>([]);

    useEffect(() => {
        const timeouts: ReturnType<typeof setTimeout>[] = [];
        let lastID = 0;
        let lastMessageID = 0;
        const remove = (id: number) => setNotices(prev => prev.filter(notice => notice.id != id));
        const show = (content: ReactNode): number => {
            const id = ++lastID;
            setNotices(prev => [{id, content}, ...prev]);
            timeouts.push(setTimeout(() => remove(id), NOTIFICATION_DURATION_MS));
            return id;
        };

        notificationMessageObservable.addListener("ui.notification", (message: string | null) => {
            if (message)
                lastMessageID = show(message);
            else
                remove(lastMessageID);
        });
        roomVisitorsObservable.addListener("ui.notification", ({joined, left}) => {
            for (const userName of left)
                show(<span className="text-gray-400"><b>{userName}</b> left</span>);
            for (const userName of joined)
                show(<span className="text-pink-400"><b>{userName}</b> joined</span>);
        });

        return () => {
            timeouts.forEach(clearTimeout);
            notificationMessageObservable.removeListener("ui.notification");
            roomVisitorsObservable.removeListener("ui.notification");
        };
    }, []);

    if (notices.length == 0) return null;

    return <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 pointer-events-none">
        {notices.map(({id, content}) =>
            <div key={id} className="px-4 py-2 text-sm text-gray-200 bg-gray-800 rounded-md yj-surface-convex">
                {content}
            </div>
        )}
    </div>;
}
