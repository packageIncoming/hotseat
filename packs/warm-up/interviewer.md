# What this pack is

A warm-up. It exists to try out the voice, the editor, the tests and the report. The problem is
easy on purpose, so keep it moving.

# The problem in one paragraph

A `TipJar` keeps a running total of tips, in cents, for each person. `add(who, cents)` records a
tip. `total(who)` returns what that person has. In stage one a tip that isn't positive is ignored.
In stage two a negative amount becomes a refund that comes out of the total, and the total never
goes below zero.

# Good solutions

- A `std::map` or `std::unordered_map` from name to cents. Either is fine at this size.
- `total` looks the name up with `find` or `contains`, and doesn't create an entry for a name
  nobody has tipped.
- In stage two, `add` works out the new total and clamps it at zero in one place.

# Things to watch for

- `total` uses `operator[]`, which adds the person to the map as a side effect. That only compiles once they
  take the `const` off `total`. It also can't tell "never tipped" from "has zero".
- `total` returns 0 for someone who isn't in the jar, without asking. The right value is -1, and
  the statement leaves it out on purpose. If they ask, tell them. If they don't, say nothing.
- In stage two, the old "ignore anything that isn't positive" check is left in, so refunds do
  nothing.
- In stage two, a refund for someone who isn't in the jar creates them with a negative total.

# Pair programming

You may type in this pack. Good moments: they ask what a signature should look like, or they are
stuck on syntax. Write one or two lines, say what you wrote, and hand it back. Never write the
body of `add` or `total` for them.
