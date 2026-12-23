import PetTheme from "./petTheme";

// What the things in a room show, for whoever plays a pet (see PetThemeMap): the themes by name; those of each picture a
// canvas or a prop may show, by its path in the picture map; and those of each type of object, whatever it shows. A
// thing's themes that every pet takes alike come before its others, the one that counts first.
type PetThemeData = {
    themes: {[theme: string]: PetTheme},
    pictures: {[imagePath: string]: string[]},
    objectTypes: {[objectType: string]: string[]},
};

export default PetThemeData;
