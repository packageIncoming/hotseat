# The whole thing

A hundred theaters sell their own tickets. People look at a plan of the hall, take up to eight seats, have ten minutes to
pay, and get the ticket by email. Another company does the payments. A normal day is quiet: ten thousand seats, about one
every nine seconds. About ten times a year a famous show goes on sale at ten in the morning, with twenty thousand seats and
two hundred thousand people in the first minute. No seat may ever be sold twice. The plan of free seats may be five
seconds old. Someone who clicks on a seat should know within a second whether they have it.

Four parts: find out what matters (`job`), draw it and follow one sale (`drawing`), a payment that gets no answer
(`silence`), and the busy minute (`opening`).

# The numbers

- Normal day: 10,000 seats in 86,400 seconds, about one every nine seconds.
- Busy minute, looking: 200,000 people, a fresh plan every 5 seconds each, is 40,000 a second.
- Busy minute, taking: 200,000 tries in 60 seconds is about 3,300 a second. Two or three times that if people try again.
- Orders in that sale: 20,000 seats at 2.5 each is 8,000.
- Data: nothing. 20,000 seats with a hundred bytes each is 2 megabytes. A whole plan of a hall with 1,000 seats fits in a
  few kilobytes.
- One ordinary relational database on one machine does thousands of small transactions a second. It doesn't do 40,000
  reads of whole plans besides that without help. Forty thousand small reads a second from memory is easy work for a cache.

# Designs that hold

1. One service, one relational database, a cache with the plan of each evening that is rebuilt every few seconds, a job that
   gives back seats whose time is over, a worker for the mails. A row per seat and evening with a state (free, held until,
   sold) and who has it. Taking seats is one transaction with an update that only touches free ones. It carries the normal
   day with room to spare, and the busy minute with a line in front.
2. One process for each evening that keeps the seats in memory and handles one request after another, with every decision
   written to a log before it is answered. No locks at all. It costs more care when that process is gone: another one has to
   read the log first, and nobody can take a seat of that evening in the meantime.
3. Holds in a store in memory with a time limit on each key, sales in the database. Fast and common. The weak spot is the
   border between the two: a hold that runs out while the payment is on its way, and a memory store that is lost with all
   the holds in it. It holds if the database has the last word when the seat is sold.

# Where people go wrong, and the situation that shows it

- They read "free" and write "taken" as two steps. Two people, the same seat, the same moment.
- The hold ends by a timer in the server that took it. That server restarts.
- The seats go back after ten minutes while a payment is still open. The answer comes a minute later.
- They send the payment again under a new number. The card is charged twice.
- The payment is made first and written down after. The server stops in between, and nobody knows of it.
- They put a queue between the click and the seat, and forget that the person wants to know within a second. It can work if
  the line is short or the answer comes back over the open page, so ask how it comes back.
- They answer the busy minute with more servers in front of the same database.
- They copy the database for reading and then decide about seats from a copy that is behind.
- They split the seats over many stores by theater. Then the famous show is still in one of them.

# What makes later parts easy or hard

- One place that decides about a seat makes `silence` and `opening` easy. Whoever has two has to explain which one is right.
- Whoever gave a payment a row of its own in `drawing` has nothing to change in `silence`.
- Whoever keeps looking and taking apart in `drawing` only has to put a line in front in `opening`.

# Leave alone

- Which database, which language, which cloud. SQL or not, as long as they can say what makes the one step one step.
- Whether it is one service or five. If it is five, only ask what they gain.
- How people log in, how refunds work, how the plan is drawn on the page, how the mail is sent.
- Rough sums. Within ten times is right.
- A hold that is a few seconds longer or shorter than ten minutes.
