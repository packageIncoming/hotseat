# The whole thing

We run shops for two thousand companies. Everything that happens there is a message of about a kilobyte, thirty million a
day, ten times the average in the busiest hour. A fifth of it belongs to one company. Each company has a web address, and
we call it for every one of its messages. The first try goes out within five seconds. A call counts as failed without a yes
after ten seconds. We go on trying for a day, then we stop, tell the company, and keep the message for thirty days. Nothing
may be lost. Doubles are allowed if they can be told apart. Order isn't promised, but it must be possible to tell which of
two messages about one order is the later one.

Five parts: find out what matters (`job`), draw it and follow one message (`drawing`), the biggest company gets slow (`slow`),
a machine stops in the middle (`twice`), and the biggest company comes back after six hours (`back`).

# The numbers

- 30,000,000 / 86,400 s is 347 a second. Busiest hour: 3,470 a second.
- Open calls at 0.2 s each: 3,470 x 0.2 is about 700. For the biggest company alone: 700 a second x 0.2 s is 140.
- When it takes 9 s: 700 x 9 is 6,300 open calls for that one company.
- With a limit of 200 open calls and 9 s each: 200 / 9 is 22 a second. 700 - 22 is 678 a second waiting, 2.4 million in an hour.
- A day of messages is 30 GB. Thirty days are 900 GB, before copies.
- Six hours of the biggest company on an average day: 69 x 21,600 is 1.5 million messages, 1.5 GB.
- Catching up at 500 a second with 69 new ones: 1.5 million / 431 is about 58 minutes. At 700: about 40 minutes.

# Designs that hold

1. A log or queue takes the messages in. A step after it looks up the company and writes a delivery to a store: message,
   company, tries so far, when it is due next. Workers pick what is due, no more for each company than its limit, make the
   call and write down what came back. A pick is a loan with an end, so whatever a stopped worker had comes back by itself.
2. A line for each company, with a small number of calls at the same time for each. A coordinator hands lines to workers.
   Clean and easy to explain. Two thousand lines are few for most queues. The price is that somebody has to hand out the
   lines again when a worker is gone.
3. One line for the first try, and everything that didn't work or that belongs to a slow company moves to slower lines. The
   first line stays fast. It holds if a company that is known to be slow doesn't go through the first line at all.

Tries that wait longer each time, up to some minutes or an hour, with a bit of chance in them so that they don't all come
back in the same second. After some failures in a row, the company is paused, and one call now and then finds out whether it
is back.

# Where people go wrong, and the situation that shows it

- One line for all. The biggest company gets slow, and everybody waits behind it.
- "Just add workers." It takes more than six thousand, and the company's system gets slower still.
- The message is taken out of the queue before the call. The machine stops.
- They say a certain product delivers exactly once. That is true at most inside that product. The call goes to somebody else's
  system.
- A new number for each try.
- Every waiting message has its own clock and is tried again by it. One and a half million messages, each tried a dozen times
  in six hours, against a system that is down.
- When the company is back, all of it goes out at once.
- The time on the message is taken as its number, or as proof of the order. Two machines can have clocks that differ. A count
  for each order or the state itself in the message is safer.
- The loan of a message ends sooner than the longest call. A call may take ten seconds.

# What makes later parts easy or hard

- Whoever keeps the state of each delivery somewhere in `drawing` can answer `twice` and `back` from it.
- Whoever thinks of the companies apart from each other in `drawing` has little to change in `slow`.
- Whoever puts retries at the end of the same line gets into trouble in `slow` and again in `back`.

# Leave alone

- Which queue, which database, which language. Pull or push.
- The page where companies set their address, and how the secret is exchanged.
- Whether a message can be bundled with others into one call. It's a good idea if they bring it up, and not needed.
- New first or old first in `back`. Both are right with a reason.
- The exact waiting times between tries.
