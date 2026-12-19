import FileUtil from "../../util/fileUtil.ts";
import EJSUtil from "../../util/ejsUtil.ts";
import SourceTextUtil from "../../util/sourceTextUtil.ts";
import type SitemapBuilder from "../sitemapBuilder.ts";
import type AtomFeedBuilder from "../atomFeedBuilder.ts";
import type GameEntry from "../../types/gameEntry.ts";
import { GLOBAL_LAST_MOD, URL_STATIC } from "../../siteConstants.ts";

const MAKER = { "@type": "Organization", name: "ThingsPool", url: URL_STATIC };

export default class ArcadeGamePageBuilder
{
    private sitemapBuilder: SitemapBuilder;
    private atomFeedBuilder: AtomFeedBuilder;

    constructor(sitemapBuilder: SitemapBuilder, atomFeedBuilder: AtomFeedBuilder)
    {
        this.sitemapBuilder = sitemapBuilder;
        this.atomFeedBuilder = atomFeedBuilder;
    }

    async build(entry: GameEntry): Promise<void>
    {
        const relativeURL = `${entry.dirName}/page.html`;
        const rawText = await FileUtil.readSource(entry.dirName);
        const lines = rawText.split(/\r?\n/);

        const playLinkImagePath = (entry.playLinkImagePathOverride == undefined) ? "play.png" : entry.playLinkImagePathOverride;

        let description = "";
        let keywords = "";
        let lastmod = entry.lastmod ?? GLOBAL_LAST_MOD;

        // The lines at the top that say something of the page, in any order: its description, keywords and date.
        let contentStart = 0;
        for (; contentStart < lines.length; ++contentStart)
        {
            const line = lines[contentStart];
            if (line.startsWith(":d:"))
                description = line.substring(3);
            else if (line.startsWith(":k:"))
                keywords = line.substring(3).toLowerCase().replaceAll("-", " ");
            else if (line.startsWith(":l:"))
                lastmod = line.substring(3).trim();
            else
                break;
        }
        if (description.length == 0)
            console.error(":d: is missing in -> " + entry.title);
        if (keywords.length == 0)
            console.error(":k: is missing in -> " + entry.title);

        const contentLines: string[] = [];
        const imagePaths: string[] = [];

        const paragraphLinesPending: string[] = [];

        const endParagraph = () => {
            if (paragraphLinesPending.length > 0)
            {
                contentLines.push(`<p>${paragraphLinesPending.join("<br>")}</p>`);
                paragraphLinesPending.length = 0;
            }
        };

        for (let i = contentStart; i < lines.length; ++i)
        {
            let line = lines[i];
            line = line.trim();

            if (line.length == 0) // empty line
            {
                endParagraph();
            }
            else if (line.startsWith("[")) // Paragraph Title
            {
                endParagraph();
                const paragraphTitle = (line.match(/\[(.*?)\]/) as string[])[1].trim();
                if (paragraphTitle.length > 0)
                {
                    contentLines.push(`<h2>${paragraphTitle}</h2>`);
                }
            }
            else if (line.startsWith("<")) // image reference
            {
                endParagraph();
                const imgName = (line.match(/<(.*?)>/) as string[])[1];
                if (imgName.length > 0)
                {
                    const imgPath = `${URL_STATIC}/${entry.dirName}/${imgName}.jpg`;
                    imagePaths.push(imgPath);
                    contentLines.push(`<img class="l_image" src="${imgPath}" alt="ThingsPool - ${entry.title} (Screenshot ${imagePaths.length})">`);
                }
            }
            else // plain text
            {
                paragraphLinesPending.push(SourceTextUtil.toHTML(line));
            }
        }
        endParagraph();
        if (entry.videoTag != null && entry.videoTag != undefined)
        {
            contentLines.push(entry.videoTag);
        }

        // The entry's own properties last, so that it can say more exactly what kind of thing the game is.
        const structuredData = (entry.structuredData == undefined) ? undefined : {
            "@context": "https://schema.org",
            "@type": "VideoGame",
            name: entry.title,
            description,
            url: entry.playLinkURL,
            mainEntityOfPage: `${URL_STATIC}/${relativeURL}`,
            image: `${URL_STATIC}/${entry.shareImage?.path ?? `${entry.dirName}/entry.jpg`}`,
            screenshot: (imagePaths.length > 0) ? imagePaths : undefined,
            author: MAKER,
            publisher: MAKER,
            ...entry.structuredData,
        };

        await FileUtil.write(relativeURL, await EJSUtil.createStaticHTMLFromEJS("page/static/arcadeGame.ejs", {
            entry, relativeURL, description, keywords, playLinkImagePath, structuredData, content: contentLines.join("\n")
        }));
        // An address cut back to the folder (as from a file beside the page) would otherwise find no page.
        await FileUtil.write(`${entry.dirName}/index.html`, await EJSUtil.createStaticHTMLFromEJS("page/static/forward.ejs", {
            title: entry.title, url: `${URL_STATIC}/${relativeURL}`
        }));

        this.sitemapBuilder.addEntry(relativeURL, lastmod);
        this.atomFeedBuilder.addEntry(`${URL_STATIC}/${relativeURL}`, entry.title, lastmod,
            (description.length > 0) ? description : entry.title);
    };
}
