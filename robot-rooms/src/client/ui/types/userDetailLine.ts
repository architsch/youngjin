// A field of a user's document, as UserDetailsUtil words it.
export default interface UserDetailLine
{
    name: string;
    value: string; // "" for a map, whose own fields are the lines after it
    depth: number; // how many maps it is in
}
