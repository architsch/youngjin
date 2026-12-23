// A thing placed in a room that an answer could send a helper or a pet to (see HelperBehaviorUtil.describeThing), as
// whoever plays it describes it to what finds the words for it (see ChatThingUtil): its type, and the picture it shows,
// its light's color (a place in the light palette) or the words written on it, where it has them.
type ChatThingSubject = {
    objectType: string,
    picture?: string,
    color?: number,
    text?: string,
};

export default ChatThingSubject;
