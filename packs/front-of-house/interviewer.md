# The problem

`WaitingList` is the waiting list of a restaurant. `join(name, people)` puts a party at the end.
`seat(seats)` is called when a table comes free. It goes from the front and seats the first party with no
more people than seats, takes it off the list and gives back its name. When that happens, every party in
front of it that is still waiting has been passed over once more. A party that has been passed over three
times and doesn't fit blocks everybody behind it: the table stays empty until that party gets one. Those in
front of it can still be seated. When nobody gets the table, `seat` gives back an empty string and nothing
changes, the counts included.

In the second stage `join` can come in for a name that is on the list. That party keeps its place and its
count, and gets the new size. `leave(name)` takes a party off and says whether it was there. A party that
left or was seated and joins again is new.

In the third stage `fill(seats)` seats several parties at one table. It goes from the front once, and
everyone who fits in the seats that are left sits down. It gives back their names in order. A party that is
still waiting with at least one party behind it that sat down has been passed over once more, once for
the table and not once for each party. A party that was already passed over three times and doesn't fit in
what is left ends it, and the other seats stay empty. `seat` stays as it was.

# Good solutions

- A `std::vector` of a small struct with the name, the size and the count. Every call goes through the list
  once. With a few hundred parties that is plenty.
- `std::list` or `std::deque` of the same struct. Also fine.
- One private function that both `seat` and `fill` go through, with a limit on how many parties sit down.
  Two loops that agree with each other are fine too.
- A map from name to size and count next to a list of names in order also works. It has to be kept in step
  in `seat`, `join`, `leave` and `fill`.

# What makes a later stage easy or painful

- Second stage. Easy when size and count sit in the entry of the party, in one container: find the entry,
  change the size. Painful when the count lives in a map by name, or in a list with a place for each party,
  because every way off the list has to clean it up.
- Third stage. Easy when the counting happens after it is known who sits down. Painful when the count goes up
  inside the loop as soon as somebody is skipped, or when `fill` is a loop around `seat`: each call to `seat`
  counts again.

# What the assistant writes when it isn't told

It sees the header and the last run. Everything in this problem was only said out loud.

- First stage: the first party that fits, with no count at all. It builds, it reads well, and it's wrong from
  the fourth table on. Input: a party of six in front, four couples behind them, four tables for four. The
  fourth couple gets the fourth table, and should not.
- Second stage: `join` that adds a second entry for the same name, or one that takes the old entry out and puts
  a new one at the end. Input: two couples, the first calls back as three, a table for four. It has to be the
  first one's.
- Third stage: `fill` as a loop around `seat` with the seats that are left. Input: a party of seven, six couples
  behind them, a table for six gets filled. They have been passed over once, and this code says three times, so
  the next table for two stays empty.

# Mistakes to expect

- The count goes up for everyone who doesn't fit, also when the table stays empty in the end. Input: a party of
  six alone, four tables for four, then a couple joins and a table for four comes free. The couple should get it.
- The check for three comes before the check whether they fit. Then a party that was passed over three times
  never gets a table. Input: a party of four that was passed over three times, and a table for four.
- `>` in place of `>=` with three. The party is passed over a fourth time.
- An index or an iterator is used after the erase.
- `join` for a name on the list sets the count back to zero. Whether that is right is something to ask.
- `fill` keeps going after a party that was passed over three times didn't fit.
- `fill` counts a party as passed over when nobody behind it sat down.

# Leave alone

- Speed. Going through the whole list on every call is fine at this size.
- `int` for people and seats, names passed by value or by reference, one file or two.
- That sizes and seats aren't checked. They are always at least one.
- What is in `main.cpp`.
- How much of it the assistant wrote.
