# Cannons

Reference: @src/shared/object/types/objectTypeConfig/cannonObjectTypeConfig.ts , @src/shared/object/types/objectTypeConfig/cannonBallObjectTypeConfig.ts , @src/server/object/util/cannonUtil.ts , @src/server/object/util/cannonBallUtil.ts , @src/shared/object/util/cannonStateUtil.ts , @src/shared/object/util/cannonBallStateUtil.ts , @src/shared/object/util/cannonAimUtil.ts , @src/shared/object/util/cannonBallMotionUtil.ts , @src/shared/object/util/cannonBlastUtil.ts , @src/shared/physics/util/physicsSphereUtil.ts , @src/shared/object/util/objectObstacleUtil.ts , @src/shared/graphics/mesh/composition/util/cannonCompositionUtil.ts , @src/client/object/types/gameObject/cannonGameObject.ts , @src/client/object/types/gameObject/cannonBallGameObject.ts , @src/client/object/util/cannonBlastThrowUtil.ts , @src/client/ui/components/hud/selection/cannonEditOptions.tsx

An object anyone buys and sets down, which the server then plays: it fires balls at whoever is near, a few in a row each time it is switched on, until it has none left and turns to scrap.

## The cannon
- **Placed** as an attached object standing out of a floor or a wall, never a ceiling, in a cube of its own (see [object_attachment.md](../geometry/object_attachment.md)). It is the one object as solid as a block (see [physics.md](../geometry/physics.md)).
- **Bought each time**: its type has a price, which the server takes as it accepts the add (see [inventory.md](inventory.md)). Nothing comes back for one removed. Single-player rooms have none, nothing there playing one.
- **Anyone's** to switch off and on, in a restricted zone too, and to move, subject to restricted zones, but only an **admin's** to remove until it is scrap: so is the block it hangs on, which goes only with it (see [object_attachment.md](../geometry/object_attachment.md#changing-the-supporting-block)).
- **Clicked in play mode**, its switch is thrown (`PlayModeClickCallbackMap`, see [game_mode.md](game_mode.md)), whoever clicks. A throw is play, not an edit: it stays out of the undo history, and scrap takes none.
- **Selected** in edit mode alone, scrap too. A working one has no tools there but an admin's to remove it.
- **One metadata key** (`CannonState`) holds all of it, in two parts: the switch, which is a user's (and the server's, as it ends a row of shots), and the rest (where in its round it is, the balls left, its aim, the time left, the shots of its row), which is the server's. `CannonStateUtil` merges a value into the stored one by the part it carries, so neither overwrites the other's, whichever word comes last.
- **Played by the server** (`CannonUtil`, stepped from the socket flush, while someone is in the room): it rests, then turns after the nearest player for as long as it takes to be aimed, stands aimed a moment, fires that way, waits, and turns again. Its row fired (a set number of shots since it was switched on), it stands a moment and switches itself off; its last ball fired, it turns to scrap instead.
  - **How long it keeps still** before it turns is picked at random each time, from a range of its own for each case: just installed (`CANNON_INSTALLED_REST_SECONDS`), just switched on (`CANNON_SWITCHED_ON_REST_SECONDS`), after a shot (`CANNON_FIRE_INTERVAL_SECONDS`). Just installed is one that still holds its switch alone, as its user added it; one loaded with its room goes on with the time it had left.
  - **Whom it turns after**: the nearest player at each step, wherever they are, in its range and sight or not. A ghost is nobody, and so is a helper; with nobody, it keeps still until someone comes.
  - **Aimed** once it has had them in its sights a while without a break: pointing at them, from where it may fire at them (in range, not too near, within its barrel's tilt, in clear sight of its muzzle, which no object a ball bounces off blocks (a mirror, an NPC, another cannon), nor a pet, which takes the ball instead, see [pet.md](pet.md)). The while is the server's to count, and starts over with whoever is the nearest.
  - **It turns slowly**, so that whoever keeps going round it outruns it and is never fired at.
  - Switched off it does nothing, and starts over from a rest, with a new row, once on. Any word of its switch since the server's last step counts as a throw (each one stores a value of its own), so off and on again between two steps starts it over too.
- **Scrap** is the same object in its last phase, for good: played no more, with no switch to throw, as solid as it was (so a ball still bounces off it, and a path leads round it), still one of the cannons its room may hold, and anyone's to move, remove, or turn a quarter at a time (its `QuarterTurns`, which nothing else of a cannon's reads).
- **Told sparingly**: the room hears its state only where a browser would show a difference, never time passing nor its row's count. Its own switching off goes out as a word no user may send, which a browser tells from a throw. Its turning to scrap is the one word of the server's part that counts as a change to the room's object: a browser's tools and agents hear of it as one.
- **Kept by the room's saves** as it stands, scrap included, so a reload or a restart goes on from there. At shutdown it keeps still.

## The ball
- A non-persistent object only the server adds, moves or removes (`CannonBallUtil`), under the same key (`CannonBallStateUtil`): where it is, how it moves, how many times it has bounced, and off how many blocks in a row, or that it burst and whom it threw. A room's saves keep it as it flies, like a bill.
- **Flight**: straight and weightless, turned a little by a fan's stream, as a sphere swept through the room (`PhysicsSphereUtil`). The room's sides and its top stop nothing: a ball goes out through a gap in a wall or a hole in the ceiling, and is taken away silently far outside.
- **What it strikes** decides what becomes of it, with the count it carries of the blocks it has bounced off in a row (`CannonBallState.voxelBouncesInARow`), none as it is fired:
  - **A block**, or the room's own floor: it bounces and counts one more, until the count is at its most (`CANNON_BALL_VOXEL_BOUNCES_IN_A_ROW`): then it bursts and leaves a bill (see [inventory.md](inventory.md)). What else hangs on a block (a picture, a lamp, a fan, a label, a door) stops no ball: the block behind it does.
  - **An object spheres bounce off** (`ColliderConfig.bouncesSpheres`: a mirror, an NPC, a cannon, a cannon's or a pet's scrap) or **another ball**: it bounces, and the count starts over.
  - **A body** (a player, a pet): it bursts, and leaves no bill.
- **Bouncing**:
  - Off a block, a cannon or scrap as off a solid box, by the way out of it where the two touch: aslant at an edge or a corner.
  - Off a mirror as light does, by the way the mirror faces, whichever part of it the ball touches.
  - Off an NPC as off an upright cylinder: level off its side, straight away from its middle line, and up off the top of its head. A player is round to a ball the same way.
  - Off another ball as billiard balls do, each pushed off the other by what a bounce adds.
  - It bounces only off what it is closing on, so what it has bounced off, or sets off from inside, lets it go.
  - Each bounce adds a set amount to its speed, along the way the bounce sends it, up to the most a ball goes. A stream speeds one up less far than that, and one that bounces have made faster not at all.
  - Its state counts each bounce, which is how a browser knows of one it has yet to show.
  - Each frightens the pets near, less than a burst does and from less far (see [pet.md](pet.md#cannons)). Two balls off each other are a bounce each.
- **Bursting** breaks nothing. Other balls within its blast of the spot bounce off it, and bodies within are thrown (`CannonBlastUtil`): players' characters, a person's or an agent's, and pets. Each goes straight away from the ball's middle and up off its feet, as hard for all; for the one the ball struck, that is off their side where the two met.
- **Who throws a body** is whoever moves it: a browser the ones it has a Rigidbody for (its own user's player and pets), on hearing of the burst, and the server an agent's and the pets it plays. Either's moves are then believed for a while, as far as the blast carries a body (`PlayerMotionCheckUtil`).
  - The burst tells which way the one the ball struck goes, as the server had the two meet: their browser has them somewhere else by then, and would otherwise throw them by where they have got to. One the blast only reached goes away from the burst from where their browser has them.

## In a browser
- **A ball flies itself** between the server's words (as it is fired, whenever something turns it, that it burst), by the wall clock, so that slow frames don't leave it behind.
  - A bounce off anything that stands still (a block, or an object spheres bounce off) it makes at once, as the server's ball does. If the server's word of it doesn't come in a moment, the server's ball never bounced: this one goes back to the way it went, past what it bounced off (after a block, past everything, turning and bursting only as the server says). Until that word, it shows no burst on what the bounce leads it to.
  - Each bounce is shown once, as sparks and a clang about the ball (`cannonBallBounceObservable`): as the browser makes it, or, for one only the server's ball made (off another ball, say), as the server's word counts it.
  - A burst it can foresee (on the block that ends it) it shows at once.
  - At a body it waits briefly for the server's word, and flies on if none comes.
- **The barrel** turns toward the aim last told, faster when behind, and is on it as it fires. Switched off, it droops under a rising "Z" (on a wall, it hangs straight down), which is gone at once as it wakes.
- **A throw of its switch**, anyone's, shows everyone the word for what it is now, over the cannon and no wider than it (`cannonSwitchedObservable`, see [particles.md](../graphics/particles.md)). Its own switching off shows none.
- **Parts** are posed from the state and the face it stands on (`CannonCompositionUtil`): the barrel's facing, and the balls left on its counters (see [instanced_mesh_composition.md](../graphics/instanced_mesh_composition.md)).
  - **Counters**: the number as a digital display shows it, in glowing segments on a black panel, each panel's digits laid out along the panel's own axes as the renderer turns it, so they read the right way round on any face.
  - On a floor, one on each side of the pillar. On a wall, three, each upright as the room has up: one on the pillar's side to either hand, and one on the plate, facing out of the wall, over the pillar, in place of the pillar's upper side's. Its lower side has none.
  - Green, or red and blinking once few balls are left. The digits dim with the camera's distance, down to the black.
  - **As scrap** the same parts lie wrecked, dark, with no counter: the barrel fallen from a broken pillar the way it would hang asleep (down a wall, or on a floor the way it last turned), then a quarter further round, clockwise as seen from in front of its face, for each of its turns, inside the cube it is solid as. The turn to scrap is told once (`cannonScrappedObservable`) and shows nothing of itself after it.
- **Buying**: the add button shows the price and takes no press short of it. The add is optimistic, and the server answers a refused one with a removal. A bought object stays out of the undo history (see [game_mode.md](game_mode.md)).
- **Thrown**: the user's own player is thrown as the burst says (see above), and in play mode the camera shakes hard (see [camera_control.md](../graphics/camera_control.md)).
- Sounds and effects: see [audio.md](../audio/audio.md) and [particles.md](../graphics/particles.md).

## Walking round one
- A path planned over the voxel grid, for an agent's body or a helper, treats a cannon as a block (`ObjectObstacleUtil`).
- A helper is never aimed at, hides nobody from a cannon, and is thrown by no blast: a ball bounces off it where it stands, the server's collider for it going where it is shown (see [agents.md](../networking/agents.md)). A cannon is one of the things helpers go and look at, until it is scrap.

## Agents
They buy, switch and move cannons, and turn and remove scrap, through the same signals, see cannons (scrap marked as such, with the way it lies) and balls in what they look at, and are told when one throws them (see [agents.md](../networking/agents.md)).
