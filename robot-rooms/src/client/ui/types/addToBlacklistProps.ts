import BlacklistedUser from "../../../shared/user/types/blacklistedUser";

export default interface AddToBlacklistProps
{
    // Given the blacklist with the user on it.
    onAdd: (users: BlacklistedUser[]) => void;
}
