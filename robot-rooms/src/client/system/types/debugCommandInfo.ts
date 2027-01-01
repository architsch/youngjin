// A debug command as the list of them tells it (see DebugCommandMap).
export default interface DebugCommandInfo
{
    // What is typed, its parameters named: NEEDED, [OPTIONAL].
    usage: string;
    explanation: string;
    // What is typed with every parameter at its default. Left out for a command typed as its usage says.
    getDefaultText?: () => string;
    // Left out for a command every server has.
    isAvailable?: () => boolean;
}
