import { useLayoutEffect, useRef } from "react";
import IconButton from "../../input/iconButton";
import CloseIcon from "../../../svg/icons/closeIcon";
import MessageLinkUtil from "../../../../../shared/object/util/messageLinkUtil";
import ChatInputEditUtil from "../../../util/chatInputEditUtil";
import MessageLinkOpenUtil from "../../../util/messageLinkOpenUtil";
import ScreenControlPicture from "../../basic/screenControlPicture";
import CountdownPie from "../../basic/countdownPie";
import { PLAYER_MESSAGE_EXPIRATION_MS } from "../../../../../shared/system/sharedConstants";
import { SENT_MESSAGE_MAX_LINES, SENT_MESSAGE_MIN_TEXT_SCALE } from "../../../../system/clientConstants";
import TextFitUtil from "../../../util/textFitUtil";

export default function ChatSentMessage({sentMessage, sentMessageSince, clearSentMessage}
    : {sentMessage: string, sentMessageSince: number, clearSentMessage: () => void})
{
    const textRef = useRef<HTMLDivElement>(null);

    // Fitted before it is seen, and again whenever the screen changes size.
    useLayoutEffect(() => {
        const text = textRef.current;
        if (!text)
            return;
        const fit = () => TextFitUtil.fit(text, SENT_MESSAGE_MAX_LINES, SENT_MESSAGE_MIN_TEXT_SCALE);
        fit();
        window.addEventListener("resize", fit);
        return () => window.removeEventListener("resize", fit);
    }, [sentMessage]);

    // Shares space with selection menus, so it sits at the bottom of the stack. Its sides go no further than the chat
    // bar's: the field's left edge and the Send button's right (see Chat). Its links open as a speech bubble's do.
    return <div className="flex flex-row gap-2 justify-start items-center absolute left-3 bottom-14 z-0 w-fit max-w-[calc(100%-1.5rem)] h-fit p-1 bg-gray-800/50 rounded-md yj-surface-convex">
        {/* How long until it clears itself (see Chat). */}
        <CountdownPie startedAt={sentMessageSince} durationMs={PLAYER_MESSAGE_EXPIRATION_MS}/>
        <div ref={textRef} className="min-w-0 wrap-break-word leading-normal text-white">{MessageLinkUtil.parse(sentMessage).map((segment, i) => (segment.kind == "text")
            ? <span key={i}>{segment.text}</span>
            : (segment.kind == "link") ? <span key={i} title={segment.href}
                onClick={() => MessageLinkOpenUtil.open(segment.href)}
                className={`${ChatInputEditUtil.chipClassNames} cursor-pointer pointer-events-auto`}>{segment.label}</span>
            : <ScreenControlPicture key={i} control={segment.control}/>)}
        </div>
        {/* Pictured in messages by a hand-made copy (see ScreenControlPicture): a new icon or color goes there too. */}
        <IconButton icon={<CloseIcon/>} size="sm" onClick={clearSentMessage}/>
    </div>;
}
