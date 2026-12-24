# Pet

## What a pet has

```
A pet has a dependence, a sociability, an aggressiveness, a bravery and a curiosity.
Each of these traits is Low (-1), Medium (0) or High (+1).

A pet has a zodiac sign.
Each sign is drawn to 2 other signs and put off by 2 others.

A pet has a health, an energy, an anger, a horror, a sadness and a fatigue.
Each of these is a number from 0 to 1.
A new pet has health = 1 and energy = 1, and the rest = 0.
```

## Health and energy

```
Health goes from 1 to 0 in 6 hours of play.
Energy goes from 1 to 0 in 1.5 hours of play.
A wrench adds 1/3 to health.
A battery sets energy to 1.

IF health = 0, THEN the pet dies and leaves a scrap behind.
IF less than 1 hour of health is left, THEN the pet stays within 2 units of its owner.
IF energy = 0, THEN the pet hears nobody, and only wanders at 0.2 times its pace.
```

## Anger, horror, sadness and fatigue

```
Each second:
    anger   = anger   - 0.08 * anger
    horror  = horror  - 0.06 * horror
    sadness = sadness - 0.03 * sadness
Fatigue goes from 0 to 1 in 20 minutes awake, and from 1 to 0 in 90 seconds asleep.

WHILE another pet attacks it, each second:
    anger   = anger   + 0.15
    sadness = sadness + 0.05
    health goes down 45 times as fast

WHILE a pet it hates is within 6 units AND it may attack, each second:
    anger   = anger   + 0.15

WHILE it sees a thing within 4 units, each second:
    IF the thing angers it,   THEN anger   = anger   + 0.03  (up to 0.65)
    IF the thing scares it,   THEN horror  = horror  + 0.012 (up to 0.6)
    IF the thing saddens it,  THEN sadness = sadness + 0.012
    IF the thing bores it,    THEN fatigue goes up 50% faster
    IF the thing gladdens it, THEN anger and sadness go down 200% faster

IF a pet attacks another pet near it,    THEN anger = anger + 0.3  AND horror = horror + 0.5.
IF a cannon ball bursts near it,         THEN anger = anger + 0.1  AND horror = horror + 0.7.
IF a fan's wind throws somebody near it, THEN anger = anger + 0.05 AND horror = horror + 0.35.
IF a cannon ball's blast reaches it,     THEN it loses 0.75 hours of health.

The farther away a thing or a fright is, the less it does.
```

## Emotions

```
IF horror >= 0.4, THEN the pet is scared.
IF anger >= 0.5, THEN the pet is angry.
IF sadness >= 0.5, THEN the pet is sad.
IF fatigue >= 0.7, THEN the pet is sleepy.
IF several of these hold, THEN the one farthest past its number counts.
IF none of these holds AND sadness < 0.2, THEN the pet is glad.

The pet's face and words show its emotion.
```

## Likes and dislikes

```
How much pet A likes pet B =
      2    * (1 IF A's sign is drawn to B's sign, -1 IF A's sign is put off by B's sign, ELSE 0)
    + 0.5  * A's sociability
    + 0.25 * B's sociability
    - 0.75 * A's aggressiveness
    - 0.5    IF both have High aggressiveness
    - 0.75   IF A has Low bravery AND B has High aggressiveness
    + 0.25   IF both have the same dependence
    + 0.75 * luck, a number from -1 to 1 which is fixed for the pair

IF this is >= 1.5, THEN A loves B.
IF this is <= -1.5, THEN A hates B.

Every pet is scared by danger, blades and creepy things, saddened by decay and bleak things,
    bored by paperwork, and gladdened by toys, sweets, parties, games, flowers and pets.
Any other thing gladdens a pet which likes it, and angers, scares, saddens or bores a pet which dislikes it.
A pet likes or dislikes a thing by its sign and its traits.
A pet it loves gladdens it like a thing.
```

## People

```
A pet keeps to one person at a time: its owner 75% of the time, or else someone near it.
It stays within its leash of that person.
IF that person gets more than 1.5 units past the leash, THEN it goes after them, once its current action ends.
```

## Urgent actions

```
An urgent action interrupts any action below it in this list, and any idle action.

1. Chat
    IF a person within 5 units speaks while facing it,
        THEN it turns to them, answers, and stays for 6 seconds after its answer.
    Its answer may raise or lower its anger or sadness by 0.35, its horror by 0.3, or its fatigue by 0.25
        (for a pet of Medium traits).
2. Panic
    IF horror >= 0.75,
        THEN it runs about UNTIL horror < 0.25, and meanwhile horror goes down 4 times as fast.
3. Flee
    IF something frightens it AND it has enough horror to be scared,
        THEN it runs away for 3 to 5 seconds,
        ELSE it backs off for 1.5 to 2.5 seconds.
    A pet in a fight does neither.
4. Watch
    IF someone builds, removes or changes something within 8 units,
        THEN it watches them UNTIL 8 to 12 seconds after their last change,
        UNLESS it is busy with a person (called, on a task, hugging or following).
    At most 3 pets watch the same person at once.
5. Attack
    IF anger >= 0.7 AND a pet it hates is within 6 units AND it may attack,
        THEN 75% of the time it attacks that pet for 6 to 14 seconds,
        ELSE it lets that pet be.
    After an attack, anger = anger - 0.5.
    After an attack, or letting a pet be, it may not attack for 3 to 7 minutes.
    IF another pet attacks it,
        THEN it fights back or else flees, and one that flees may not attack for 2 to 5 minutes.
6. Cry
    IF sadness >= 0.7,
        THEN it cries for 7 to 12 seconds.
    After a cry, sadness = sadness - 0.5, and it does not cry for 60 seconds.
7. Come
    IF a person says its name from farther away, or without facing it,
        THEN it goes to them and stays for 3 to 5 seconds.
8. Wind
    IF a fan's wind lifts it,
        THEN it bounces 3 to 5 times, and then steps out of the wind.

An attack or a cry does not start WHILE the pet hugs or follows a person, or sleeps.
```

## Idle actions

```
An idle action starts only WHILE the pet stands idle or wanders.
IF several could start at once, THEN the first in this list does.
Most of them wait a while between two of their kind (see "What its traits change").
After a chat or one of these actions, it starts no other for 8 to 16 seconds, but going up to a person.

1. Sleep
    IF fatigue >= 0.92,
        THEN it sleeps UNTIL fatigue = 0, or until an urgent action wakes it.
2. Romp for joy
    IF it has just had a hug, a cuddle, a happy answer, a battery or a wrench,
        THEN it may romp about for 4 to 8 seconds.
3. Go up to a person
    IF its owner, or else another person, is within 5 units,
        THEN it hugs them or else follows them, for 10 to 16 seconds.
    At most 1 pet hugs or follows the same person at once.
    It stops 3.2 units from them to hug, and 3.2 units to follow, and does not step back IF they come nearer.
    Once it has stopped, it goes up to them again only IF they get more than 3 units farther away than that.
    IF they get more than 8 units away, THEN it leaves them.
    IF there is nobody it can go up to, THEN it waits as long again before it looks.
4. Small talk
    IF a pet it does not hate is idle within 3.2 units,
        THEN the two talk by turns.
5. Act on a thing
    EVERY 2 to 5 minutes,
    IF a thing within 5 units stirs it,
        THEN it says so, and:
            IF the thing angers it,   THEN it strikes the thing for 3 to 5 seconds, and anger = anger - 0.3
            IF the thing scares it,   THEN it flees from the thing
            IF the thing gladdens it, THEN it cuddles the thing, or romps about it
            IF the thing saddens it,  THEN it cries, or mopes
            IF the thing bores it,    THEN it mopes
6. Remark
    IF a person is within 6 units, THEN it says a word to them.
    IF a thing is within 5 units, THEN it says a word on the thing.
7. Game
    IF a pet it does not hate is idle within 5 units,
        THEN it asks that pet to a chase or a dance, which lasts 12 to 20 seconds.
8. Romp
    IF the person it keeps to is within its leash,
        THEN it romps about of itself, as long as it does for joy.
9. Wander
    Otherwise it stands for 8 to 24 seconds, then walks to a place within 12 units, and so on.
```

## What its traits change

```
                                                   Low           Medium        High
Aggressiveness
    each gain of anger is multiplied by            0.6           1             1.5
    each loss of anger is multiplied by            1.4           1             0.6
    each gain of sadness is multiplied by          1.4           1             0.7
    chance to fight back when attacked             11.25%        37.5%         67.5%
Bravery
    each gain of horror is multiplied by           2.25          1.5           0.75
    each gain of sadness is multiplied by          1.3           1             0.8
    units within which a fright reaches it         13            10            7
Dependence
    units of leash                                 no leash      8             3.5
    seconds between going up to a person           240 to 480    60 to 120     14 to 28
    chance that it hugs them                       20%           35%           50%
    seconds between remarks to a person            100 to 200    90 to 180     60 to 120
Sociability
    seconds between small talks                    150 to 300    80 to 160     50 to 100
    seconds between remarks on a thing             45 to 90      55 to 110     80 to 160
    seconds between games                          800 to 1600   400 to 800    235 to 500
    seconds between romps of itself                500 to 1000   300 to 600    165 to 365
    chance to romp for joy                         9%            15%           21%
    chance to join a game                          50%           80%           100%
Curiosity
    chance to take a stair when it wanders         15%           25%           40%
```
