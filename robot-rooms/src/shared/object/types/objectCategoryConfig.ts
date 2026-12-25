export default interface ObjectCategoryConfig
{
    // Per-room cap, spent by every type in the category together (mesh pool, clutter, stored size).
    // Unset for categories a room holds no collection of.
    maxCountPerRoom?: number;
    // What the user is told its objects are called, those of every type in it together (e.g. as the cap is reached).
    pluralDisplayName: string;
}
