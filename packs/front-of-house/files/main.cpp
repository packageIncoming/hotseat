#include <iostream>

#include "waiting_list.hpp"

int main() {
    WaitingList list;
    list.join("Okafor", 2);
    list.join("Lindqvist", 4);
    std::cout << "table for four: " << list.seat(4) << "\n";
}
