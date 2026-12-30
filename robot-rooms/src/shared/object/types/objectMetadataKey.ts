export type ObjectMetadataKey = number;

export const ObjectMetadataKeyEnumMap: Record<string, number> =
{
    SentMessage: 0, // for objects that can send object-messages (e.g. players)
    ImagePath: 1, // for objects that are meant to display an image from the web
    InstancedMeshComposition: 2, // properties of the mesh instances that are being used to render the 3D object
    // Retired (slot reserved): a canvas's "{col},{row}" frame atlas cell, now its InstancedMeshComposition.
    // Read only by ObjectGroup's migration.
    CanvasFrameCoords: 3,
    // Text drawn by LabelText. Generic (not door-specific) so every labeled object reads the same key.
    Label: 4,
    DestinationRoomId: 5, // for doors: which room this one opens onto ("" if it opens onto nowhere)
    DestinationDoorLabel: 6, // for doors: which door of that room to arrive behind (by its Label)
    DoorType: 7, // for doors: whether the door offers itself as a room's default entrance
    // Label ink as a "LabelColor" palette position, separate from the text.
    LabelColor: 8,
    // Lamp color and strength as two quantized characters (see LampObjectTypeConfig), always read and
    // written together.
    LightProperties: 9,
    // Label lettering: whether its size fits the text to the patch, and the size used when it doesn't (see
    // LabelTextUtil).
    LabelFont: 10,
    // Preferences only an admin may set (see AdminPrefsUtil), e.g. a player's ghost mode.
    AdminPrefs: 11,
    // Clockwise quarter-turns of a flat object's content about its facing, as seen from the front (see
    // QuarterTurnsUtil). Generic, so any flat type may read it.
    QuarterTurns: 12,
    // Comma-separated keywords an admin gives an object of any type, for scripts to find it by (see ObjectTagUtil).
    Tags: 13,
    // For volumes: the name of the user a volume's stretch of the room is kept for, besides the room's
    // superuser, which makes it a restricted zone (see RestrictedZoneUtil); or ZONE_USER_NAME_FOR_NOBODY,
    // for the superuser alone. Absent or empty, it is no zone.
    ZoneUserName: 14,
    // A fan's setting, which sets its blades, how hard its wind pushes and how far it reaches: one quantized
    // character (see FanObjectTypeConfig).
    ForceProperties: 15,
    // A fan's color as one character, a position in its palette, which paints its housing and tints its wind (see
    // FanObjectTypeConfig).
    FanColor: 16,
    // "1" on an AI agent's player, set by the server at spawn (see ServerUserManager.addUserToRoom). No signal may set it.
    AgentMark: 17,
    // Which way a helper faces, and how far up or down it looks, as the server plays it, shown to its room and never kept
    // (see NpcFacingUtil). No signal may set it.
    Facing: 18,
    // Retired (slots 19 and 20 reserved): a helper's wander radius and personality, now in its BehaviorPrefs. Read only
    // by ObjectGroup's migration.
    // What a speaker is busy with, which its bubble shows (see SpeakerActivity): a helper's is shown by whoever plays it,
    // and a player's set by its user's browser (see PlayerActivityUtil) or, for an agent, its tools (see AgentTypingUtil).
    // Never kept (see ServerUserManager).
    Activity: 21,
    // How an object behaves, one base-94 character per setting, then a description (see BehaviorPrefsUtil). Generic, so
    // any type may read it; an NPC's say how it is played as a helper, as an admin sets them.
    BehaviorPrefs: 22,
    // A mirror's surface: its color and how opaque it is over the reflection, one quantized character each (see
    // MirrorObjectTypeConfig), always read and written together.
    MirrorProperties: 23,
    // A cannon's state, or a cannon ball's, as quantized characters: the first a switch a user may set (a cannon's,
    // on or off), the rest what the server alone writes as it plays them (see CannonStateUtil, CannonBallStateUtil).
    CannonState: 24,
    // Who a pet is, or was, for one that is scrap: its traits as quantized characters, then its name (see
    // PetIdentityUtil). Set as it is generated, and never again but by an admin, for a pet a room keeps (see
    // ServerPetObjectTypeConfig).
    PetIdentity: 25,
    // What a pet shows of itself as whoever plays it sets it (see PetShownStateUtil): what it is doing, its face, its
    // battery indicator and its rust.
    PetState: 26,
    // How a pet the server plays is (see PetNeedsUtil), which the room keeps for it. No signal may set it.
    PetNeeds: 27,
    // On a player: the pets its user owns, each with how it was when last told (see PetRecordUtil), kept in their row
    // between visits. A user sets only how their pets are; which pets it lists is the server's to change.
    Pets: 28,
    // For doors: a web page this one leads out of the game to, whatever room it names ("" if none). An admin's alone to
    // set.
    DestinationUrl: 29,
    // Retired (slot 30 reserved): the face a helper showed, never kept.
    // A rent kiosk's home: the name of its restricted zones and its monthly fee, as an admin sets them, and who rents it
    // until when, which the server alone writes (see ZoneRentStateUtil).
    ZoneRent: 31,
    // Whose line the words a helper now says answer, by their player's object ("" for any other words): told as it is
    // played, never kept. No signal may set it.
    AnswerTo: 32,
    // The colors a rent kiosk glows in, while nobody rents its home and while somebody does, one quantized character
    // each (see ZoneRentObjectTypeConfig), always read and written together.
    ZoneRentColors: 33,
    // Whom the words an NPC now says are for, by their players' objects, separated by commas ("" for nobody's): an answer's,
    // a greeting's or a word's about a task. Told as it is played, never kept. No signal may set it.
    SpokenTo: 34,
}
