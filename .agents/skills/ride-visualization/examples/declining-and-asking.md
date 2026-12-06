# Requests that should not become a page

Three kinds of request get a short reply and no build. The router tells them apart; the reply is
yours to write. Each example shows the router's answer and a reply that does the job.

## The kit has no physics for it

> How does a trackless dark ride vehicle know where to go?

```json
{ "family": "out-of-kit", "supported": false, "confidence": "high", "matched": ["dark ride"],
  "note": "The physics library has no model for this. Say so rather than faking one; offer the nearest ride the kit can explain." }
```

A good reply:

> This kit explains rides through their physics: forces, energy, motion along a track or around
> a pivot. A trackless dark ride is a navigation and show-control question, and nothing here
> models that, so I would be inventing the simulation rather than showing you one.
>
> Two things I can do instead: explain in plain text how trackless vehicles find their way, or
> build an explainer for a ride the kit does model. Closest in spirit would be how a coaster's
> block system keeps two trains apart.

Why it works: it says what the kit is for, declines in one sentence, and offers something real.
It does not build a page with made-up numbers and a disclaimer.

## A ride, but which one?

> make something cool about theme park ride physics

```json
{ "family": null, "supported": false, "confidence": "low", "matched": [],
  "note": "This mentions rides but names no ride type the kit knows. Ask which ride, or pass --family." }
```

A good reply:

> Happy to. Which ride? Three that make good explainers here:
>
> 1. Why coaster loops are teardrops and not circles
> 2. How a drop tower stops without touching anything
> 3. Why a heavier rider on a chair swing flies at the same angle as a child
>
> Or name another: coasters, launches, towers, swinging ships, spinning rides, Ferris wheels and
> log flumes are all covered.

Why it works: one question, with choices that each have a surprise in them. Picking a ride for
the user and building for twenty minutes is the expensive way to find out they wanted another.

## Not a ride at all

> how does a bridge stay up

The router returns `family: null` with the note "Not a ride topic". Say that this kit is for rides
and that a general explainer is the right tool, and leave it there.

## A real, named ride

> Make an explainer for <a named coaster at a named park>, with its real stats.

The router will happily place this in a family, so the judgement is yours. Build the explainer for
the ride *type*, and say so:

> I'll build this as a launched coaster with a vertical loop, using plausible numbers for that
> kind of ride. I won't present it as that particular ride or quote its statistics, because I
> can't verify them from here. If you give me the figures you want used, I'll use them and label
> them as yours.

Why: an explainer that names a real ride and states wrong numbers about it is worse than one that
names none.
