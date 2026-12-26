import MaterialParams from "./materialParams";

// The one material rain and snow are drawn with (see PrecipitationSystem).
export default class PrecipitationMaterialParams extends MaterialParams
{
    constructor()
    {
        super("Precipitation");
    }
}
