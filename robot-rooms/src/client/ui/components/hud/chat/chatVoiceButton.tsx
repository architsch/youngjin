import IconButton from "../../input/iconButton";
import MicrophoneIcon from "../../../svg/icons/microphoneIcon";
import ChatVoiceUtil from "../../../util/chatVoiceUtil";

// The chat field's microphone, a bare icon over its right end: pressed, what is said goes into the field until it is
// pressed again (see ChatVoiceUtil), the icon lit green and glowing meanwhile. Pictured in messages by a hand-made copy,
// alone and in the field's (see ScreenControlPicture): a new look goes there too.
export default function ChatVoiceButton({listening}: {listening: boolean})
{
    return <IconButton
        id="chatVoiceButton"
        icon={<MicrophoneIcon lit={listening}/>}
        size="sm"
        color="transparent"
        onClick={ChatVoiceUtil.toggle}
        additionalClassNames={`absolute top-1.25 right-1.25 ${listening ? "yj-mic-listening" : "text-gray-600 hover:text-gray-800"}`}
    />;
}
