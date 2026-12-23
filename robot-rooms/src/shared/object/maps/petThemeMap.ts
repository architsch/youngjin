import PetTheme from "../types/petTheme";
import PetThemeData from "../types/petThemeData";

// What things show, once given (see use).
let data: PetThemeData | undefined = undefined;

// The themes of the things in a room (see PetTheme), the same wherever a pet is played: the server's own, and a
// browser's once it has fetched them along with what pets chat in (see PetLineMap.use). Until then, and of a copy
// written before there were any, a pet feels nothing about the things around it.
const PetThemeMap =
{
    use: (given: PetThemeData | undefined): void =>
    {
        data = given;
    },
    getTheme: (name: string): PetTheme | undefined =>
    {
        return data?.themes[name];
    },
    // The themes a thing shows, by its type and, where it shows a picture, that picture's path ("" for none).
    getThemesOf: (objectType: string, imagePath: string): string[] =>
    {
        if (data == undefined)
            return [];
        return [...(data.objectTypes[objectType] ?? []), ...(data.pictures[imagePath] ?? [])];
    },
}

export default PetThemeMap;
