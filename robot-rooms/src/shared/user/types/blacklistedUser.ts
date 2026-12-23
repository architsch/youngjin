// A user whom an admin has barred from the game (see BlacklistUtil).
export default interface BlacklistedUser
{
    userID: string;
    userName: string; // as it was when they were barred
}
