// The words logs give a page's device and browser in, from its User-Agent header.
const UserAgentUtil =
{
    getDevice: (userAgent: string): string =>
    {
        if (/Android/i.test(userAgent))
            return "android";
        if (/iPhone|iPad|iPod/i.test(userAgent))
            return "ios";
        return /Mobi/i.test(userAgent) ? "mobile" : "desktop";
    },
    getBrowser: (userAgent: string): string =>
    {
        return BROWSERS.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? "other";
    },
}

// The first that matches: most name the browsers they are built on too.
const BROWSERS: [string, RegExp][] = [
    ["edge", /Edg(e|A|iOS)?\//],
    ["samsung", /SamsungBrowser\//],
    ["whale", /Whale\//],
    ["kakaotalk", /KAKAOTALK/i],
    ["opera", /OPR\/|Opera/],
    ["firefox", /Firefox\/|FxiOS\//],
    ["chrome", /Chrome\/|CriOS\//],
    ["safari", /Safari\//],
];

export default UserAgentUtil;
