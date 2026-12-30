import LogUtil from "../../../shared/system/util/logUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import MmdbUtil from "../../system/util/mmdbUtil";
import { IP_REGION_FILE_PATH } from "../../system/serverConstants";
import UserRegion from "../types/userRegion";

const IpRegionUtil =
{
    // The country and the city an address belongs to, told on this machine alone; undefined if neither is known.
    find: async (ip: string | undefined): Promise<UserRegion | undefined> =>
    {
        if (ip == undefined)
            return undefined;
        try
        {
            const record = await MmdbUtil.find(IP_REGION_FILE_PATH, ip) as any;
            const country: string = record?.country?.names?.en ?? record?.country?.iso_code ?? "";
            const city: string = record?.city?.names?.en ?? "";
            return (country != "" || city != "") ? {country, city} : undefined;
        }
        catch (err)
        {
            // A machine without the file, as every one but the VPS is, knows no regions.
            if ((err as NodeJS.ErrnoException).code != "ENOENT")
                LogUtil.log("IpRegionUtil.find failed", {errorMessage: ErrorUtil.getErrorMessage(err)}, "high", "error");
            return undefined;
        }
    },
}

export default IpRegionUtil;
