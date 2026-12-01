import { URL_ROBOT_ROOMS, URL_STATIC } from "../siteConstants.ts";

// The building the home page shows (public/front, whose README tells how its pictures were made): the picture's size,
// how much of its top is roof, and each door's button laid over it, all in the picture's own pixels. A button's own
// picture (`<name>.webp`) is that many times as fine as `pictureScale` says.
export const HomeFrontData: {
    dirName: string,
    width: number,
    height: number,
    roofHeight: number,
    pictureScale: number,
    alt: string,
    doors: { name: string, alt: string, url: string, left: number, top: number, width: number, height: number }[]
} = {
    dirName: "front",
    width: 1001,
    height: 1496,
    roofHeight: 345,
    pictureScale: 2,
    alt: "The front of ThingsPool's house, a Victorian shop front: the door to the Club on its left, the door to the Library on its right.",
    doors: [
        { name: "club", alt: "Club: play Robot Rooms", url: URL_ROBOT_ROOMS, left: 162, top: 908, width: 313, height: 564 },
        { name: "library", alt: "Library", url: `${URL_STATIC}/library.html`, left: 522, top: 908, width: 311, height: 564 },
    ],
};
