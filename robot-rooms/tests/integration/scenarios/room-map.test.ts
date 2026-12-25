/** The single-player room map (see @docs/networking/single_player_mode.md). */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import "../../../src/shared/room/roomMapDependencies";
import ServerRoomFileUtil from "../../../src/server/room/util/serverRoomFileUtil";
import ImageMapUtil from "../../../src/shared/graphics/image/util/imageMapUtil";
import RoomFile from "../../../src/shared/room/types/roomFile";
import RoomMapUtil from "../../../src/shared/room/util/roomMapUtil";
import SinglePlayerModeConfigMap from "../../../src/shared/singlePlayer/maps/singlePlayerModeConfigMap";

const ROOMS_ROOT_PATH = path.join(process.cwd(), "../public/app/assets/rooms");

const roomMap = () => RoomMapUtil.getRoomMap("SinglePlayerRoomMap");

function readFileBytes(roomPath: string): Buffer
{
    return fs.readFileSync(path.join(ROOMS_ROOT_PATH, `${roomPath}${RoomFile.FILE_EXTENSION}`));
}

describe("the single-player room map", () => {
    it("lists exactly the room files under its root directory, each by its path there without the extension", () => {
        const roomPathsOnDisk = (fs.readdirSync(ROOMS_ROOT_PATH, {recursive: true}) as string[])
            .map(filePath => filePath.split(path.sep).join("/"))
            .filter(filePath => filePath.endsWith(RoomFile.FILE_EXTENSION))
            .map(filePath => filePath.slice(0, -RoomFile.FILE_EXTENSION.length))
            .sort();
        expect(roomPathsOnDisk.length).toBeGreaterThan(0);
        expect(roomMap().getRoomPaths().slice().sort()).toEqual(roomPathsOnDisk);
        for (const roomPath of roomPathsOnDisk)
            expect(roomMap().hasRoomPath(roomPath)).toBe(true);
        expect(roomMap().hasRoomPath("no-such-room")).toBe(false);
    });

    it("holds the room every single-player mode is played in", () => {
        const modes = Object.keys(SinglePlayerModeConfigMap);
        expect(modes.length).toBeGreaterThan(0);
        for (const mode of modes)
            expect(roomMap().hasRoomPath(SinglePlayerModeConfigMap[mode].roomPath), mode).toBe(true);
    });

    it("lists only files this build reads as rooms, each gzipped and finished in a texture pack the game has", () => {
        for (const roomPath of roomMap().getRoomPaths())
        {
            const fileBytes = readFileBytes(roomPath);
            expect(RoomFile.isGzipped(fileBytes), roomPath).toBe(true);
            const roomFile = ServerRoomFileUtil.decode(fileBytes, "room");
            expect(ImageMapUtil.getImageMap("VoxelTexturePackImageMap").hasImagePath(roomFile.texturePackPath), roomPath)
                .toBe(true);
        }
    });
});
