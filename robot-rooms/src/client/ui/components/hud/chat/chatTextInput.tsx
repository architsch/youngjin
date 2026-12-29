import { ClipboardEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { chatFocusLostObservable, chatTextInputObservable, chatTypingObservable, chatVoiceObservable,
    numActiveInputElementsObservable } from "../../../../system/clientObservables";
import { OBJECT_MESSAGE_MAX_LENGTH } from "../../../../../shared/system/sharedConstants";
import Button from "../../input/button";
import ChatInputEditUtil from "../../../util/chatInputEditUtil";
import ChatTypingUtil from "../../../util/chatTypingUtil";
import ChatFocusUtil from "../../../util/chatFocusUtil";
import ChatVoiceUtil from "../../../util/chatVoiceUtil";
import ChatVoiceButton from "./chatVoiceButton";

// Pasted text and drops come as plain text where a browser can keep them so; elsewhere, pastes are taken as text here,
// and drops refused.
const EDITABLE = getPlainTextEditing() ? "plaintext-only" : "true";

// A line to type in, in which a web address becomes a chip once written out (see ChatInputEditUtil), and the message
// it holds carries as a link (see MessageLinkUtil). Its content is the browser's own while typing, so that IME (CJK)
// composition goes undisturbed: it is read as typed, and drawn anew only when changed from outside (e.g. cleared once
// sent, or spoken into by its microphone). When it has the keyboard is ChatFocusUtil's. Pictured in messages by a
// hand-made copy (see ScreenControlPicture): a new look goes there too.
export default function ChatTextInput({textInput, setTextInput}
    : {textInput: string, setTextInput: (newTextInput: string) => void})
{
    const editorRef = useRef<HTMLDivElement>(null);
    // The message the editor was last drawn or read as.
    const shownRef = useRef<string | undefined>(undefined);
    // Whether a paste is being taken, whose addresses are complete however they end.
    const pastingRef = useRef(false);
    // Whether the field currently counts toward active inputs.
    const focusedRef = useRef(false);
    // Lit while the user is typing a line, as the dots by their name show it (see ChatTypingUtil).
    const [lit, setLit] = useState(chatTypingObservable.peek());
    const [voice, setVoice] = useState(chatVoiceObservable.peek());
    const [focused, setFocused] = useState(false);
    const [focusLost, setFocusLost] = useState(chatFocusLostObservable.peek());
    // On a touch screen a focused field holds the keyboard up, which has a microphone of its own: room goes to typing.
    const voiceShown = voice != "unavailable" && (ChatFocusUtil.keepsFocus() || !focused);
    const listening = voice == "on";

    useEffect(() => {
        chatTypingObservable.addListener("ui.chatTextInput", setLit);
        chatVoiceObservable.addListener("ui.chatTextInput", setVoice);
        chatFocusLostObservable.addListener("ui.chatTextInput", setFocusLost);
        return () => {
            chatTypingObservable.removeListener("ui.chatTextInput");
            chatVoiceObservable.removeListener("ui.chatTextInput");
            chatFocusLostObservable.removeListener("ui.chatTextInput");
        };
    }, []);

    useEffect(() => {
        const editor = editorRef.current;
        if (!editor)
            return;
        ChatFocusUtil.attach(editor, () => setTextInput(""));
        const stopKeepingEnd = ChatInputEditUtil.keepEndInView(editor);
        return () => {
            stopKeepingEnd();
            ChatFocusUtil.detach(editor);
            // Released on unmount while focused (e.g. hidden as edit mode opens), as TextInput is.
            if (focusedRef.current)
                release();
        };
    }, []);

    const onFocus = () => {
        ChatFocusUtil.onFocus();
        if (focusedRef.current)
            return;
        focusedRef.current = true;
        setFocused(true);
        numActiveInputElementsObservable.change(n => n + 1);
        ChatTypingUtil.focus(true);
        // Its microphone goes from view with the keyboard up, and so stops listening.
        if (!ChatFocusUtil.keepsFocus())
            ChatVoiceUtil.stop();
    };

    const release = () => {
        focusedRef.current = false;
        setFocused(false);
        numActiveInputElementsObservable.change(n => n - 1);
        ChatTypingUtil.focus(false);
    };

    const onBlur = () => {
        if (!focusedRef.current)
            return;
        release();
        ChatFocusUtil.onBlur();
    };

    useEffect(() => {
        const editor = editorRef.current;
        if (editor && textInput !== shownRef.current)
        {
            ChatInputEditUtil.show(editor, textInput);
            // Spoken words drawn in while it has the keyboard (see ChatVoiceUtil) are typed on from.
            if (document.activeElement === editor)
                ChatInputEditUtil.placeCaretAtEnd(editor);
            shownRef.current = textInput;
            chatTextInputObservable.set(textInput);
            ChatTypingUtil.change(textInput);
        }
    }, [textInput]);

    const commit = () => {
        const editor = editorRef.current;
        if (!editor)
            return;
        ChatInputEditUtil.linkAddresses(editor, pastingRef.current);
        pastingRef.current = false;
        ChatInputEditUtil.limit(editor, OBJECT_MESSAGE_MAX_LENGTH);
        const message = ChatInputEditUtil.read(editor);
        // Emptied, it holds nothing at all, which shows the placeholder.
        if (message.trim().length == 0 && editor.textContent == "")
            editor.replaceChildren();
        shownRef.current = message;
        setTextInput(message);
        chatTextInputObservable.set(message);
        ChatTypingUtil.change(message);
    };

    // Android's keyboards compose every word, Latin ones too, so what is being composed is told as it is typed.
    const onInput = (event: FormEvent<HTMLDivElement>) => {
        if (!(event.nativeEvent as InputEvent).isComposing)
        {
            commit();
            return;
        }
        const message = ChatInputEditUtil.read(event.currentTarget);
        chatTextInputObservable.set(message);
        ChatTypingUtil.change(message);
    };

    // Enter sends (see ChatSendButton) rather than breaking the line. A chip goes whole.
    const onKeyDownHere = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.nativeEvent.isComposing)
            return;
        if (event.key == "Enter")
            event.preventDefault();
        else if ((event.key == "Backspace" || event.key == "Delete") && editorRef.current
            && ChatInputEditUtil.removeChipAt(editorRef.current, event.key == "Backspace"))
        {
            event.preventDefault();
            commit();
        }
    };

    const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
        event.preventDefault();
        if (!editorRef.current)
            return;
        pastingRef.current = true;
        ChatInputEditUtil.insertText(editorRef.current, event.clipboardData.getData("text/plain").replace(/\s+/g, " "));
        commit();
    };

    useEffect(() => {
        window.addEventListener("keydown", ChatFocusUtil.onKeyDown);
        return () => {
            window.removeEventListener("keydown", ChatFocusUtil.onKeyDown);
        };
    }, []);

    // min-w-0 removes the default intrinsic width, so the field (not the Send button) shrinks on phones. Its line, scrolled
    // to the caret and selectable inside #uiRoot's select-none layer, stands between its buttons and runs under neither.
    return <div
        id="chatField"
        className={`flex items-center flex-4 min-w-0 h-10 m-1 rounded-md bg-gray-200 pointer-events-auto yj-surface-concave transition-[border-color,box-shadow] duration-150 ${(lit || listening) ? "yj-field-typing" : ""}`}
    >
        {focusLost && <Button
            id="chatFocusButton"
            name="Click me to start typing"
            size="sm"
            highlight={true}
            onClick={ChatFocusUtil.take}
            additionalClassNames="mx-1 whitespace-nowrap yj-field-focus-button"
        />}
        <div
            id="chatTextInput"
            ref={editorRef}
            contentEditable={EDITABLE}
            role="textbox"
            aria-label="My Message"
            data-placeholder={listening ? "Listening..." : (focusLost ? "" : "My Message")}
            enterKeyHint="send"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            className={`flex-1 min-w-0 h-full leading-10 pl-2 ${voiceShown ? "pr-1" : "pr-2"} text-left whitespace-nowrap overflow-hidden text-base text-gray-900 outline-none cursor-text select-text empty:before:content-[attr(data-placeholder)] ${listening ? "empty:before:text-green-600 empty:before:font-bold" : "empty:before:text-gray-400"}`}
            onInput={onInput}
            onCompositionEnd={commit}
            onKeyDown={onKeyDownHere}
            onPaste={onPaste}
            onDrop={EDITABLE == "true" ? (event) => event.preventDefault() : undefined}
            onFocus={onFocus}
            onBlur={onBlur}
        />
        {voiceShown && <ChatVoiceButton listening={listening}/>}
    </div>;
}

function getPlainTextEditing(): boolean
{
    try
    {
        const probe = document.createElement("div");
        probe.contentEditable = "plaintext-only";
        return probe.contentEditable == "plaintext-only";
    }
    catch
    {
        return false;
    }
}
