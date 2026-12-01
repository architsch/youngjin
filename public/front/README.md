# The home page's building

The house the home page shows, and its two doors, laid over it as buttons (see `ssg/data/homeFrontData.ts`, which
holds their sizes and places, and `ssg/views/page/static/index.ejs`).

- `building.webp`: the whole building, doors included.
- `club.webp`, `library.webp`: a door with its signboard each, twice as fine as the building's picture, everything
  else transparent. The page lays each over its place on the building, where it glows when pointed at.

## Where the pictures come from

**The building** is plate No. 12 of *Street Architecture: A Series of Shop Fronts and Façades, Characteristic of and
Adapted to Different Branches of Commerce*, by the architects Victor Delassaux and John Elliott, engraved on steel by
Philip Brannon (London: John Weale, 1855): the front of a printseller's shop and house. The scan is the Getty Research
Institute's, on the Internet Archive as [gri_33125008754182](https://archive.org/details/gri_33125008754182) (leaf 36),
which lists the book as not in copyright: a work of 1855, it is in the public domain. The plate was fetched whole and
lossless (2036 x 3000 px, SHA-256 `f3d2d21d...5a608`) and isn't kept here:

```
https://iiif.archive.org/image/iiif/3/gri_33125008754182%2fgri_33125008754182_jp2.zip%2fgri_33125008754182_jp2%2fgri_33125008754182_0036.jp2/full/max/0/default.png
```

**The doors** are made from three photographs from Unsplash, each free to use under the
[Unsplash License](https://unsplash.com/license) (none is an Unsplash+ photo), and none is kept here:

| Part | Photograph | Author | Source |
|---|---|---|---|
| The Club's door, and the timber frame both doors stand in | a close up of a wooden door on a building (Bydgoszcz, Poland) | Stan Adrian | [husLV-q-JCU](https://unsplash.com/photos/a-close-up-of-a-wooden-door-on-a-building-husLV-q-JCU) |
| The Library's door | a close up of a wooden door with a glass | Chris Hardy | [TiKB8RWfHc8](https://unsplash.com/photos/a-close-up-of-a-wooden-door-with-a-glass-TiKB8RWfHc8) |
| The Club door's brass knob | A close up of a wooden door with a metal knob | Maria Kovalets | [_u8I_n_bog4](https://unsplash.com/photos/a-close-up-of-a-wooden-door-with-a-metal-knob-_u8I_n_bog4) |

**The signboards** are lettered in [Oswald](https://github.com/googlefonts/OswaldFont) SemiBold (Copyright 2016 The
Oswald Project Authors, SIL Open Font License 1.1), drawn by a browser and kept as a picture: no font file ships with
the site.

## What was done to them, with sharp

The plate:

- **Read as grey** from its red channel, where the paper's brown stains all but vanish (levels 38 to 236).
- **Made two storeys of three**: rows 1052 to 1394 (the upper storey) are left out.
- **Made two bays wide**: of the ground floor only the two shop-window bays are kept, side by side, each to hold a
  door. Left out are the two side doorways (columns 164 to 334 and 1384 to 1556) and the shop's own door between the
  bays (columns 767 to 995; the same count of columns a little to one side in the rows of the upper windows, of the
  cornice's consoles, of the cresting and of the roof, where that keeps a part whole or a rhythm even). What the
  dormer left on the roof is painted out.
- **Made taller at the foot**: one course of stone (rows 2093 to 2152) comes twice, for taller bays.
- The plate's parts sit a row or two lower towards its right, which is evened out, and two parts are blended over
  six columns where they meet. Hatching a pixel apart is smoothed to its mean along each row: any smaller copy turns
  it into stripes of its own.
- **The shopfront brought up to the house's light**: the plate hatches the whole shopfront (between its rusticated
  pilasters, from the top of its cornice to the ground) a shade darker than the house above. Its broad shading is
  divided out and it is printed at about the upper storey's tone, its lines keeping their darkness against it.
- **Toned** as ink `#241f1c` on paper `#e4d8c0`, and **cut out of the sheet**: whatever the paper's white reaches from
  the sheet's edge is transparent, with a strip of the plate's pavement left under the building.

The doors, each a single leaf in a timber frame that fills its bay:

- **The frame** is the panelled door's own: its posts either side and the foot of the rail above. An intercom on
  its left reveal is painted out with the same stretch of frame from above it.
- **The Club's door** is that photograph's leaf. Its handle is covered by the brass knob of the third photograph,
  with the shadow it would cast.
- **The Library's door** is the half-glazed door's leaf in the same frame, turned round (so that each door's knob is
  on its outer side), the frame brought to the leaf's lightness (in L\*a\*b\*). The photograph stops short of the
  door's top: the missing height is made of its own rows of glass and stile, mirrored, under a top rail and a
  moulding that are its bottom rail and the glass's lower moulding turned over. The glass is darkened, what it
  reflects left faint in it.
- **Both printed as the plate is**: the light they were photographed in evened out (each of frame, leaf and glass
  apart, at the scale of a door's panel), so that no sunlit patch or glare on the varnish stands out, and their
  highlights held down; then their lightness put into the plate's own ink and paper, leaning a little toward a
  warmer paper (`#cca070`) for wood. The knob keeps a little more light than the wood.
- **Each in a recess, lit as the plate is**, from the upper left (as its windows' recesses show, with their shadow
  down the left and across the top). Where the photograph has panelled reveals either side of the frame, the
  recess's side walls are painted in their place, plain wall on the plate's own ramp from ink to paper with the
  faint grain and streaks of its printing: the left one in deep shade, equally dark on both doors and nearly as dark
  as the upper windows' own left reveals, the right one in the light. Across the top of both walls the head's shadow ends in a diagonal, deepest by the frame and none at the
  façade, mirror images of each other, and on the frame's head it lies with a crisp edge where the leaf begins.
- A dark line is drawn between each leaf and its frame.

Signboards "Club" and "Library" hang over the doors where the plate's shop had "Robinson" and "Printseller".
Everything is saved as WebP (the building at quality 78, the doors at 68).

The scripts are kept with the site's scratch, in `temp/home-front` (not in the repository).
