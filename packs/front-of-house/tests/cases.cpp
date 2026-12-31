#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

#include "../waiting_list.hpp"

namespace {

int failures = 0;

void fail(const std::string& why) {
    std::cout << why << "\n";
    ++failures;
}

void seats(auto& list, int table, const std::string& want, const std::string& when) {
    const std::string got = list.seat(table);
    if (got != want) fail("seat(" + std::to_string(table) + ") " + when + ": expected \"" + want + "\", got \"" + got + "\"");
}

// What comes back then is something they have to ask about, so only the names on the list are wrong.
void seats_nobody(auto& list, int table, const std::vector<std::string>& waiting, const std::string& when) {
    const std::string got = list.seat(table);
    for (const std::string& name : waiting) {
        if (got == name) fail("seat(" + std::to_string(table) + ") " + when + ": expected nobody, got \"" + got + "\"");
    }
}

std::string listed(const std::vector<std::string>& names) {
    std::string all;
    for (const std::string& name : names) all += (all.empty() ? "" : ", ") + name;
    return "[" + all + "]";
}

template <class List>
void fills(List& list, int table, const std::vector<std::string>& want, const std::string& when) {
    if constexpr (requires { std::vector<std::string>(list.fill(table)); }) {
        const std::vector<std::string> got = list.fill(table);
        if (got != want) fail("fill(" + std::to_string(table) + ") " + when + ": expected " + listed(want) + ", got " + listed(got));
    } else {
        fail("there is no fill that takes a number of seats and gives back a vector of names");
    }
}

template <class List>
void leaves(List& list, const std::string& name, bool want, const std::string& when) {
    if constexpr (requires { static_cast<bool>(list.leave(name)); }) {
        const bool got = static_cast<bool>(list.leave(name));
        if (got != want) fail("leave(\"" + name + "\") " + when + ": expected " + (want ? "true" : "false") + ", got " + (got ? "true" : "false"));
    } else {
        fail("there is no leave that takes a name and gives back true or false");
    }
}

// `first` is passed over three times by couples that join behind them.
void pass_over_three_times(auto& list, const std::string& first, int people) {
    list.join(first, people);
    for (const std::string couple : {"X", "Y", "Z"}) {
        list.join(couple, 2);
        seats(list, 2, couple, "with " + first + " (" + std::to_string(people) + ") in front of " + couple + " (2)");
    }
}

const std::map<std::string, std::function<void()>> cases = {
    {"first_who_fits", [] {
         WaitingList list;
         list.join("Six", 6);
         list.join("Two", 2);
         seats(list, 4, "Two", "with Six (6), Two (2)");
         seats(list, 6, "Six", "with only Six (6) left");
     }},
    {"third_time", [] {
         WaitingList list;
         list.join("Six", 6);
         for (const std::string couple : {"A", "B", "C", "D"}) list.join(couple, 2);
         seats(list, 4, "A", "the first time, with Six (6) in front of four couples");
         seats(list, 4, "B", "the second time");
         seats(list, 4, "C", "the third time");
         seats_nobody(list, 4, {"Six", "D"}, "after Six was passed over three times");
         seats(list, 6, "Six", "after that");
         seats(list, 4, "D", "after Six got a table");
     }},
    {"their_turn", [] {
         WaitingList list;
         pass_over_three_times(list, "Four", 4);
         list.join("Two", 2);
         seats(list, 4, "Four", "after Four (4) was passed over three times, with Two (2) behind them");
     }},
    {"nobody_waiting", [] {
         WaitingList list;
         seats(list, 4, "", "with nobody on the list");
     }},
    {"empty_table", [] {
         WaitingList list;
         list.join("Six", 6);
         for (int i = 0; i < 4; ++i) seats_nobody(list, 4, {"Six"}, "with only Six (6) on the list");
         list.join("Two", 2);
         seats(list, 4, "Two", "after four tables stayed empty and Two (2) joined behind Six (6)");
     }},
    {"new_size", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("B", 2);
         list.join("A", 5);
         seats(list, 2, "B", "with A, who called back as 5, in front of B (2)");
         seats(list, 5, "A", "after B got a table");
     }},
    {"keeps_place", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("B", 2);
         list.join("A", 3);
         seats(list, 4, "A", "with A, who called back as 3, in front of B (2)");
     }},
    {"only_once", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("A", 3);
         seats(list, 4, "A", "with only A, who called back");
         seats_nobody(list, 4, {"A"}, "after A got a table");
     }},
    {"leaves", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("B", 2);
         leaves(list, "A", true, "with A and B on the list");
         seats(list, 2, "B", "after A left");
     }},
    {"leaves_unknown", [] {
         WaitingList list;
         list.join("A", 2);
         leaves(list, "B", false, "with only A on the list");
         seats(list, 2, "A", "after that");
     }},
    {"calls_late", [] {
         WaitingList list;
         pass_over_three_times(list, "Six", 6);
         list.join("Six", 5);
         list.join("Two", 2);
         seats_nobody(list, 4, {"Six", "Two"}, "after Six was passed over three times and called back as 5");
     }},
    {"shares", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("B", 2);
         list.join("C", 3);
         fills(list, 8, {"A", "B", "C"}, "with A (2), B (2), C (3)");
         seats_nobody(list, 8, {"A", "B", "C"}, "after all of them sat down");
     }},
    {"skips_too_big", [] {
         WaitingList list;
         list.join("A", 2);
         list.join("Five", 5);
         list.join("B", 2);
         fills(list, 5, {"A", "B"}, "with A (2), Five (5), B (2)");
         seats(list, 5, "Five", "after that");
     }},
    {"one_time_each", [] {
         WaitingList list;
         list.join("Seven", 7);
         for (const std::string couple : {"A", "B", "C", "D", "E", "F"}) list.join(couple, 2);
         fills(list, 6, {"A", "B", "C"}, "with Seven (7) in front of six couples");
         seats(list, 2, "D", "after one table passed Seven over");
         seats(list, 2, "E", "after two tables passed Seven over");
         seats_nobody(list, 2, {"Seven", "F"}, "after three tables passed Seven over");
     }},
    {"nobody_behind", [] {
         WaitingList list;
         for (const std::string couple : {"A", "B", "C", "D"}) list.join(couple, 2);
         list.join("Five", 5);
         for (const std::string couple : {"A", "B", "C", "D"}) fills(list, 2, {couple}, "with Five (5) at the end of the list");
         list.join("E", 2);
         fills(list, 4, {"E"}, "after E (2) joined behind Five (5), who nobody has passed over yet");
     }},
    {"stops_there", [] {
         WaitingList list;
         pass_over_three_times(list, "Seven", 7);
         for (const std::string couple : {"A", "B", "C"}) list.join(couple, 2);
         fills(list, 6, {}, "after Seven (7) was passed over three times, with three couples behind them");
     }},
};

}  // namespace

int main(int argc, char** argv) {
    if (argc != 2 || !cases.contains(argv[1])) {
        std::cout << "no such case\n";
        return 2;
    }
    cases.at(argv[1])();
    return failures == 0 ? 0 : 1;
}
