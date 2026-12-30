import { PrecipitationType } from "./precipitationType";

// What falls in a room (see RoomWeatherUtil), and how far across the ground it goes for each unit it falls, along x
// and along z.
type RoomWeather = {
    type: PrecipitationType,
    slantX: number,
    slantZ: number,
};

export default RoomWeather;
