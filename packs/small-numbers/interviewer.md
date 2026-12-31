# The whole thing

Four trading programs of different teams run on one machine next to an exchange. The system between them and the exchange takes their
orders, checks each one, sends it over one TCP connection, and brings the answers back. Ten microseconds from hand-over to the last byte
out of the network card, for 99.9 percent of orders, bursts included. Three checks: size, price near the last trade, and the firm's
limit in that stock with all open orders counted. No order leaves unchecked. Everything is kept for years.

Five parts: find out what matters (`job`), draw the way of one order with times (`path`), two orders that are only together over the limit
(`together`), the sending process crashes (`gone`), and the record that survives the machine (`record`).

# The numbers

- Average 500 a second. Busiest second 20,000, which is one every 50 microseconds if they were spread evenly. They aren't.
- Burst: 200 within a millisecond, one every 5 microseconds. Whatever handles orders one after another has to stay under 5
  microseconds each. At 3 each: 600 of work in 1,000, no line. At 8 each: 1,600 of work, the last one is done 600 after it came.
- A few that come on top of each other wait for one another. At 3 each, the fourth is late already. That is why shorter is better even
  without a line, and why the budget is for 99.9 percent and not for all.
- One day: 500 x 23,400 seconds is 11.7 million orders. With about three answers each and a hundred bytes per message, about 5 GB a day,
  a bit over 1 TB a year.

# What things take, roughly

These are sizes, not promises. They depend on the machine, and within three times is right.

| | |
|---|---|
| Something in the nearest cache | about 1 nanosecond |
| Something in main memory | about 100 nanoseconds |
| Handing a cache line from one core to another in the same processor | 50 to 150 nanoseconds |
| The same between two processors in one machine | 100 to 400 nanoseconds |
| A call into the operating system | from about 100 nanoseconds up |
| Waking a sleeping thread, or being taken off a core | several microseconds, sometimes far more |
| Sending or receiving with a network card that is used without the operating system | 0.5 to 2 microseconds |
| The same through the operating system | about 3 to 20 microseconds, with much worse moments |
| Waiting until it's safe on a server disk that has its own reserve power | 10 to 60 microseconds |
| The same on an ordinary SSD | about a millisecond to several |
| To a machine next to it and back, without the operating system on both sides | about 2 to 6 microseconds |

# A design that holds

Each program has a ring in shared memory. One thread, alone on its core and never sleeping, looks at the four rings in turn, does the three
checks, takes the room under the limit, gives the order a number of our own, writes it to a ring for the record, puts it in the
exchange's form and sends it. Everything it needs is set up beforehand, so it never asks for memory and never waits for a lock. That is
one to two microseconds up to the network card, plus about one for sending. A second thread or the same one reads the exchange's
answers, updates positions and open orders, and passes them back through a ring for each program. Other threads send the record to a second
machine and to disk.

With one thread for all checks, two orders can't pass the limit at the same time, and nothing has to be locked. That is the main gain, and
its price is that this one thread has to stay under 5 microseconds.

If the answers are read by another thread, both touch the open orders. Then the counters are atomic, or the answers are handed to the first
thread through a ring.

# Others that hold

- The checks as a library inside each program, with the totals in shared memory and atomic adds: add first, look at the sum, take it back
  if it's too much. It saves a hand-over. In the moment between adding and taking back, a third program can be refused that would have fit.
  That is safe, just not perfect. It also means that a crash in the middle of an add leaves the total too high, and four programs can write to
  memory that the check depends on, which the teams may not want.
- A share of the limit for each program. No meeting point at all. Room lies unused, and somebody has to move shares around, slower.

# After the crash

Our own number on every order, and the last number seen from the exchange, both somewhere that outlives the process. A new process reads them
from shared memory, or a second one has followed along the whole time. It connects, says which message it saw last, gets everything after that, and puts
each open order in one of two piles: the exchange has it, or never got it. Only then are the totals right, and only then does it take new orders. Until
then everything unknown counts as open. Real exchanges work this way: what they send is numbered and can be sent again, what we send is not
safe until it was answered. What a second order with the same number does is not the same everywhere. Many exchanges refuse it or drop
it. This one doesn't look, so a design that sends again and counts on that ends up with two orders.

Asking the exchange to cancel everything when the connection breaks is a fair choice. It gets rid of open orders that nobody watches. It
costs the places in line that they had, and what traded before the cancel is still ours and has to be found out.

With a second process ready to go, somebody has to make sure that the first is really gone. The exchange helps, since it closes the old connection when
a new one comes.

# Where people go wrong, and the situation that shows it

- They design for the average. 500 a second makes everything look fine.
- They give an average time, and the budget is for 99.9 percent. The slow cases come from the scheduler, memory requests, locks, and caches that are cold after
  a quiet time.
- A thread for each step, because that's faster. Each hand-over costs, and one order gets slower. It helps only when the steps together
  take more than 5 microseconds, and then every single one has to stay under it.
- The total is read, compared, and then added to. Two programs in between.
- Only trades count against the limit. A thousand open orders can all trade in one moment.
- Room is given back when the cancel is asked for, or after a while without an answer.
- After the crash they send again what had no answer.
- The log is written with a wait for the disk, on the way of the order. Or it isn't, and they say that nothing can be lost.
- The memory between the sender and the log is full, and nobody has decided who gives way.

# What makes later parts easy or hard

- One thread that sees every order makes `together` almost nothing, and gives `record` its order for free.
- Whoever gives orders a number of their own in `path` has the key to `gone`.
- Whoever keeps all state inside the sending process has to change the drawing in `gone`.
- Whoever put a log on the way in `path` has to take it out in `record`, or defend it with a number.

# Leave alone

- The language, the network library, the format of the messages.
- Whether answers have their own thread.
- Exact times. Within three times of the table is right, and saying "I'd measure it" along with a guess is good.
- Special hardware. If they bring it up, it's a fair idea for later, but here it has to be software.
- How the trading programs decide, and how the prices get into shared memory.
