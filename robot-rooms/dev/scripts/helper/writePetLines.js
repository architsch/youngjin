// Writes what pets chat in (see PET_LINES) into the asset browsers fetch, with the game's own builder (see
// PetLinesBuilder) and without the whole build: after a change to the pets' lines, so that the two agree (a test
// compares them). The build itself writes it too (npm run beforeCommit), as does the image map editor on a save.
//
//   node dev/scripts/helper/writePetLines.js

const { load } = require("./lib/chatSample");

const m = load("writePetLines", `export { default as PetLinesBuilder } from "./src/server/ssg/builder/petLinesBuilder";`);
new m.PetLinesBuilder().build().then(() => console.log("The pets' lines are written."), (err) => {
    console.error(err);
    process.exit(1);
});
