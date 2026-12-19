export default interface GameEntry
{
    dirName: string;
    title: string;
    // What its page's <title> says, in place of "ThingsPool - " and its title: the words people search by.
    pageTitle?: string;
    playLinkImagePathOverride?: string;
    playLinkURL: string;
    videoTag?: string;
    // The date of its page, in the sitemap and the feeds, where its source names none (a `:l:` line, as a library post has).
    lastmod?: string;
    // What its page tells search engines of the game, as structured data, beyond what the page itself gives (its name,
    // description, address and pictures): schema.org's own properties (https://schema.org/VideoGame). None without it.
    structuredData?: { [property: string]: unknown };
    // The picture a link to the game's page is previewed with, in place of the site's (a path under the site's root).
    shareImage?: { path: string, width: number, height: number, alt: string };
    // Links to listings the game is on, at the foot of its page, to the addresses each listing gives (some check for
    // theirs there): a badge where an image is named (its own size, for its proportions), else a line of text.
    listingLinks?: { href: string, text: string, image?: { url: string, width: number, height: number } }[];
}
