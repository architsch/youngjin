// The chat's field as voice mode writes into it (see ChatVoiceUtil): the message it holds now, one to put in it, and the
// keyboard given to it.
export default interface ChatVoiceTarget
{
    read: () => string;
    write: (message: string) => void;
    focus: () => void;
}
