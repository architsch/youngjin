import { UserType, UserTypeEnumMap } from "../../../shared/user/types/userType";

// A guest no sign-in leads to, its browser's token the only way in: the only row a sign-in may make a member of or leave
// behind, and the sweep of stale guests delete. A row with an email is someone's account, whatever its type says.
const AnonymousGuestUtil =
{
    isAnonymousGuest: (row: {userType?: UserType, email?: string}): boolean =>
    {
        return row.userType == UserTypeEnumMap.Guest && !row.email;
    },
}

export default AnonymousGuestUtil;
