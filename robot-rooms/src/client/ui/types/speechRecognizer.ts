// The browser's SpeechRecognition, as much of it as voice mode uses (see ChatVoiceUtil): TypeScript's DOM types lack it.
export default interface SpeechRecognizer
{
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    // Every result of the session so far, each with its best alternative first.
    onresult: ((event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
    onerror: ((event: {error: string}) => void) | null;
    onend: (() => void) | null;
    start(): void;
    abort(): void;
}
