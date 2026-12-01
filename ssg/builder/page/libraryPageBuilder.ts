import EJSUtil from "../../util/ejsUtil.ts";
import FileUtil from "../../util/fileUtil.ts";
import GamePageBuilder from "./gamePageBuilder.ts";
import LibraryPostListPageBuilder from "./libraryPostListPageBuilder.ts";
import type SitemapBuilder from "../sitemapBuilder.ts";
import type AtomFeedBuilder from "../atomFeedBuilder.ts";
import { GameData } from "../../data/gameData.ts";
import { LibraryData } from "../../data/libraryData.ts";
import { GAMES_SECTION_ID, URL_STATIC } from "../../siteConstants.ts";

// The games' list had a page of its own at this address until it moved into the library.
const FORMER_GAMES_PAGE = "arcade.html";

export default class LibraryPageBuilder
{
    private sitemapBuilder: SitemapBuilder;
    private atomFeedBuilder: AtomFeedBuilder;

    constructor(sitemapBuilder: SitemapBuilder, atomFeedBuilder: AtomFeedBuilder)
    {
        this.sitemapBuilder = sitemapBuilder;
        this.atomFeedBuilder = atomFeedBuilder;
    }

    async build(): Promise<void>
    {
        await FileUtil.write("library.html", await EJSUtil.createStaticHTMLFromEJS("page/static/library.ejs", {
            entriesByCategory: LibraryData.entriesByCategory,
            gameEntries: GameData.gameEntries,
        }));
        await FileUtil.write(FORMER_GAMES_PAGE, await EJSUtil.createStaticHTMLFromEJS("page/static/forward.ejs", {
            title: "Games", url: `${URL_STATIC}/library.html#${GAMES_SECTION_ID}`
        }));

        this.sitemapBuilder.addEntry("library.html", "2026-12-01");

        // The games before the posts: the feeds list entries of one date in the reverse of this order.
        for (const entry of GameData.gameEntries)
            await new GamePageBuilder(this.sitemapBuilder, this.atomFeedBuilder).build(entry);

        for (const [category, entries] of Object.entries(LibraryData.entriesByCategory))
            await new LibraryPostListPageBuilder(this.sitemapBuilder, this.atomFeedBuilder).build(category, entries);
    }
}
