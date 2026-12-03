const HTML_OF_MARK: Record<string, string> = {"<": "&lt;", ">": "&gt;", "{%": "<", "%}": ">"};
const MARK_PATTERN = /[<>]|\{%|%\}/g;
// Text between "**" and "**" that neither starts nor ends with a space, so that "2 ** 3 ** 4" stays as written.
const TAG_PATTERN = /\*\*(?!\s)(.+?)(?<!\s)\*\*/g;

const SourceTextUtil =
{
    // A line of a source's text as HTML: "<" and ">" as written, {%x%} as the tag <x>, and **X** as
    // <span class="tag">X</span>, but in code, whose asterisks stay as written.
    toHTML: (line: string, isCode: boolean = false): string =>
    {
        line = line.replace(MARK_PATTERN, (mark) => HTML_OF_MARK[mark]);
        return isCode ? line : line.replace(TAG_PATTERN, `<span class="tag">$1</span>`);
    },
};

export default SourceTextUtil;
