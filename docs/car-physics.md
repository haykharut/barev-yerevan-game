# Car physics: plan and first iteration

Branch `hayk/car-physics`, on top of the richer streets pull request (`14895fd`). Working notes. Drop this file before a pull request.

## What was wrong

| You feel | Cause |
| --- | --- |
| Stuck on a wall you only grazed | While a circle of the car touched a wall, `drive()` threw away the whole move, froze the steering and took 3.5% of the speed 120 times a second. At 54 km/h and 10° the car did 12 km/h half a second later. |
| Hard as a rock | All speed into the wall went in one step of 1/120 s, and the shape never changed. |
| People weigh nothing | The car lost a flat 6%. From about 40 km/h it then drove right through the falling body. |

## Iteration 1, in this branch

- **Contact** (`src/crash.js`): each circle gives way like a stiff spring for up to 50 cm. Only the speed into the wall is lost, scraping takes a little, and the push at the nose or tail turns the car. Tyres slide for a moment after a blow.
- **Cars against cars**: both get their share by weight, spin when hit off centre, and dent. A bus does not move.
- **Dents** (`src/dents.js`): the metal folds back to where the wall was. The bonnet rises, posts leave a narrow mark, wheels are pushed back a little, the cabin stays. A crushed nose is shorter for the next contact too.
- **Repair**: R, fast travel, or a traffic car that is 120 m away.
- **People** (`src/ragdoll.js`, `carried`): the body folds onto the bonnet and rolls off to the side. The car slows down, dives, leans to that side and keeps a small dent.
- **Weight**: tall cars lean and dive more (`tall` in `chassis()`).

## Numbers to turn

| What | Where | Now |
| --- | --- | --- |
| How soft the metal is | `stiff` in `crash.js` | `26 ** 2`, lower is softer |
| How deep it can go | `crumple` | 0.5 m |
| How much walls slow you down | `scrape` | 0.2 |
| Bounce | `bounce` | 1.3 m/s |
| How much a person slows the car | `weight()` | 0.45 m/s + 7.5% |
| How high people fly | `carried()`, 1.2 | m/s |
| Lean of tall cars | `tall` in `actors.js` | 0.9 to 1.6 |

## Next

1. **Playtest this first** and settle the numbers above.
2. **Damage that matters**: pull to one side, lamps that go out, steam, a loose bumper. Needs a decision: does damage slow the car, or is it only looks?
3. **Suspension**: springs per car, so an off-roader wallows and the electric cars stay flat. Now all cars share one spring.
4. **Weight in driving**: heavy cars pull away and brake more slowly. This changes the timed missions, so check Wedding Express.
5. **Parts**: glass that cracks, doors and bumpers that hang or fall off.
6. **Mount Aragats** has its own driving code and still has the old contacts.

## Not checked

- How it feels at the wheel. It was only driven by a script.
- Frame time on a real graphics chip. The first dent of a car reads its whole shape once.
- Phones.
- Fire engines, ambulances and buses do not dent.
