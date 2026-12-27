# Car physics: plan and three iterations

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
- **Weight**: tall cars lean and dive more (`tall` in `rides.js`).

## Numbers to turn

| What | Where | Now |
| --- | --- | --- |
| How soft the metal is | `stiff` in `crash.js` | `26 ** 2`, lower is softer |
| How deep it can go | `crumple` | 0.5 m |
| How much walls slow you down | `scrape` | 0.2 |
| Bounce | `bounce` | 1.3 m/s |
| How much a person slows the car | `weight()` | 0.45 m/s + 7.5% |
| How high people fly | `carried()`, 1.2 | m/s |
| Lean of tall cars | `rideOf()` in `rides.js` | 0.9 to 1.6 |

## Iteration 2: handling

What was wrong: the car cornered at up to 3.4 g without sliding, so 90 km/h turned almost as tightly as 20. The handbrake slide disappeared the moment the key was let go.

- **Two axles** (`src/tyres.js`): front and rear tyres hold separately, best at 8 degrees of slip, then less. From Marco Monster, "Car Physics for Games", https://rsms.me/etc/car-physics/
- **Steering by speed**: full lock while parking, at speed only as much as the tyres can use. Common in racing games, https://gamedeveloper.com/design/implementing-racing-games-an-intro-to-different-approaches-and-their-game-design-trade-offs
- **Weight**: braking loads the front and turns in, power loads the rear.
- **Handbrake**: halves the rear grip. The tail comes out and returns over about a second.
- **Help**: the front wheels follow the slide by themselves, and turning past 35 degrees is damped.
- **Motor**: strongest from a standstill, 30% less near the top. Top speeds are the same.
- **Seen and heard**: wheels show the real angle, marks follow the path, tyres rub, the camera looks partly where the car goes.

| Full lock, saloon | Before | Now |
| --- | --- | --- |
| 36 km/h at entry | 11 m radius | 16 m |
| 72 km/h | 13 m | 24 m |
| 94 km/h | 14 m | 29 m |

Radius two seconds into the turn at just over half throttle.

Numbers to turn in `tyres.js`: `hold` 20.5 (grip, higher turns tighter), handbrake `0.5` (lower slides more), `help` 0.8 and 0.35 (lower is harder to catch), camera `0.4` in `game.js`.

## Iteration 3: every kind of car

`src/rides.js` is one table: pull, brakes, grip, tail, turning, spring, damping and how low the weight sits, each against a plain saloon. Set by hand for feel, not measured on real cars.

| Car | 0 to 70 km/h | Stops from 72 km/h | Lean in a hard turn |
| --- | --- | --- | --- |
| Electric GT | 1.5 s | 9 m | 1.1° |
| Electric SUV | 2.0 s | 10 m | 1.8° |
| Saloon | 2.3 s | 10 m | 2.3° |
| Old saloon | 3.4 s | 13 m | 3.3° |
| Off-roader | 2.5 s | 12 m | 5.5° |
| Fire engine | 4.6 s | 14 m | 3.3° |

Calculated on flat ground, in the game the lean is larger. Top speeds are the same, only the fire engine stops at 90 km/h. A light car is slowed more by a person. The electric GT now weighs 2080 kg in a crash. Mount Aragats has none of this, and the lean that iteration 1 changed there is back to what it was.

City Circuit uses the electric GT. Wedding Express measures the force in corners, which is lower since iteration 2. Neither was played through.

## Next

1. **Playtest this first** and settle the numbers above.
2. **Damage that matters**: pull to one side, lamps that go out, steam, a loose bumper. Needs a decision: does damage slow the car, or is it only looks?
3. **Parts**: glass that cracks, doors and bumpers that hang or fall off.
4. **Mount Aragats** has its own driving code and still has the old contacts and the old handling.

## Not checked

- How it feels at the wheel. It was only driven by a script, handling included.
- Frame time on a real graphics chip. The first dent of a car reads its whole shape once.
- Phones.
- Fire engines, ambulances and buses do not dent.
