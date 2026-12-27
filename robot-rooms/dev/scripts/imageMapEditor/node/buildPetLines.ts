import PetLinesBuilder from "../../../../src/server/ssg/builder/petLinesBuilder";

// What pets chat in, written as SSG writes it: their words on a picture are made of its title and keywords (see
// PetPictureUtil). Bundled and run by MapRebuilder once the map is rebuilt, from the repository's root.
new PetLinesBuilder().build().catch((err) => {
    console.error(err);
    process.exit(1);
});
