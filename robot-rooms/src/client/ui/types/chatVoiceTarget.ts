// The chat's field as voice mode writes into it (see ChatVoiceUtil): the message it holds now, and one to put in it.
export default interface ChatVoiceTarget
{
    read: () => string;
    write: (message: string) => void;
}
