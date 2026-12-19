# Homes

Reference: @src/shared/object/util/homeUtil.ts , @src/shared/object/util/zoneRentStateUtil.ts , @src/shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig.ts , @src/shared/voxel/util/restrictedZoneUtil.ts , @src/server/object/util/homeRentServerUtil.ts , @src/server/db/util/dbHomeRentUtil.ts , @src/client/object/types/gameObject/zoneRentGameObject.ts , @src/client/object/util/homeKioskLayoutUtil.ts , @src/client/object/components/speechBubble.ts , @src/client/inventory/util/homeRentUtil.ts , @src/client/system/util/serverClockUtil.ts , @src/client/ui/components/form/rentHomeForm.tsx , @src/client/ui/components/form/terminateRentForm.tsx , @src/client/ui/components/hud/selection/zoneRentEditOptions.tsx , @src/server/agent/util/agentHomeUtil.ts

A home is a part of a room that a signed-in user rents with dollars (see [inventory.md](inventory.md)): while the rent runs, only they and the room's superuser may edit there.

## Homes and kiosks
- A **home** is every [restricted zone](restricted_zone.md) of one name in a room, so it need not be one box. A zone with no name belongs to none.
- A **rent kiosk** (`ZoneRentObjectTypeConfig`) is a framed board on a wall that names a home and its monthly fee. It is an admin's alone to add, move, change and remove, in any room.
- A kiosk keeps all of it in one `ZoneRent` metadata entry (`ZoneRentStateUtil`): its **terms** (the home's name, the fee), which its editor sets, and its **rent** (the renter's name, when it ends, the fee it was paid at), which only the server sets. A user's edit replaces the terms and leaves the rent.
- **A home has one rent.** Of the kiosks that name it, the one whose rent ends last holds it, and every kiosk of the home shows that one (`HomeUtil`).
- A kiosk whose home the room has no zone of rents nothing out.

## Renting
- Anyone but a guest may rent, agents too (see [agents.md](../networking/agents.md#building)), and one home at a time, across all rooms.
- A rent runs for `HOME_RENT_PERIOD_MS` from when it is paid, for the kiosk's fee.
- **Extending** moves its end to a whole period from now, for the share of the fee that the added time makes up, in whole dollars. It is offered, and allowed, only once that comes to a dollar.
- A user asks by `RentHomeSignal`, which carries the price they were shown, and is answered by `RentHomeResultSignal` (`HomeRentOutcome`), after what they now hold. The server charges the lower of that price and its own, and refuses one that has risen past it, but for the little an extension's price rises while the asking is on its way.
- Askings are answered one at a time, whoever asks, so two can't take one home, nor one user two.
- **Both or neither**: one transaction on the user's row takes the dollars and keeps the rent there (`DBHomeRentUtil`). Nothing is written over a rent the asker's session doesn't know of, so one that another session paid for is neither lost nor paid for twice.
- The row is the record of what was paid for; the kiosk is what the room goes by, and is brought in line with the row as its renter comes into the room or asks at a kiosk (`HomeRentServerUtil`).

## Ending a rent early
- The renter may end their rent at any time, by `TerminateRentSignal`, answered by `RentHomeResultSignal` in turn with the askings to rent.
- It pays back the fee the rent was paid at, by the share of a period left, rounded down (`HomeUtil`). The kiosk keeps that fee through extensions and fee changes, so a refund never tops what the rent first cost, and once any time has passed falls short of it: no round of renting and ending pays.
- Only the rent the user's row holds is paid back, by the server's own clock. The home's kiosks are cleared at once, then the row is written as for a rent, the dollars with it; a failed write puts the kiosks back.

## While it runs
- `RestrictedZoneUtil` lets a home's renter into each of its zones, beside the superuser and whoever a zone is kept for, on the client and the server alike.
- The server ends a rent as its time is up, checked with each socket flush and as a room loads. The former renter is then kept out like anyone; what they built stays.
- A kiosk taken down hands its rent to another of its home. With the last one the rent ends, nothing paid back. A kiosk whose home is renamed takes its rent along.
- A room file carries no rent (`RoomFile`), and one loaded over a room leaves the rents of the homes it still has a kiosk of.
- Generated rooms have neither homes nor kiosks, a zone being an owner's decision (see [restricted_zone.md](restricted_zone.md#sync-and-storage)).

## On screen
- `ZoneRentGameObject` draws its words as a label does (see [label_text.md](../graphics/label_text.md)), in rows each only as tall as its words, close together in the board's middle at any size (`HomeKioskLayoutUtil`): a home for rent, or whose it is, by name, the same to everyone.
- Its renter's bubble (below) also says when the rent ends, under its buttons. The time left is counted by the server's clock (`ServerClockUtil`), which every room's arrival sets, so a browser's own clock being out changes nothing. It runs behind by however long the page took to take that room in, which only what is shown goes by: the server alone ends a rent.
- Its buttons show in a bubble hanging under the board (see [chat.md](chat.md#a-bubbles-buttons)) to whoever comes near in first person (`HomeRentUtil`). To its renter, one ends their rent, showing what that pays back as a gain. Under it, while the kiosk offers them something, one with the price on it rents a home nobody rents, or extends their own once that costs a dollar. Only an extension has small print under it, that a rent let run out may go to someone else. A member short of the price sees that one disabled.
- A press asks a guest to sign in, and anyone else to confirm: a rent, showing the price, and for a new rent, how long it lasts and the same warning; an ending, warning that the home will no longer be theirs to edit, by a red button with the refund on it, which takes no press for a longer moment than a Yes does (`TERMINATE_RENT_ARMING_DELAY_MS`, see [game_mode.md](game_mode.md)); its X closes it. The answer is waited for as when buying a shape (see [inventory.md](inventory.md)).
- A click on the board only selects it, in edit mode, for whoever may edit it.
- A single-player room, which no server holds, rents nothing out.
- On the zone plan, a named zone shows green under its name (see [restricted_zone.md](restricted_zone.md#drawing-zones)).
- In edit mode, the renter sees no red border on the home's blocks, which are theirs to edit, unless they are the room's superuser, who sees every zone's (see [restricted_zone.md](restricted_zone.md#display)).

## Who is told
- Helpers and pets are told of the homes around them and send whoever asks for a place of their own to an apartment room, a room whose description marks it as one (see [ai_chat.md](ai_chat.md#where-it-is)).
- Agents see a room's homes in look, and rent one or end their rent by tools of their own (see [agents.md](../networking/agents.md#building)).
