#pragma once

#include <algorithm>
#include <string>
#include <vector>

class WaitingList {
public:
    void join(const std::string& name, int people) {
        auto party = find(name);
        if (party != parties_.end()) party->people = people;
        else parties_.push_back({name, people, 0});
    }

    std::string seat(int seats) {
        std::vector<std::string> seated = take(seats, 1);
        return seated.empty() ? "" : seated.front();
    }

    std::vector<std::string> fill(int seats) {
        return take(seats, parties_.size());
    }

    bool leave(const std::string& name) {
        auto party = find(name);
        if (party == parties_.end()) return false;
        parties_.erase(party);
        return true;
    }

private:
    struct Party {
        std::string name;
        int people;
        int passed;
    };

    static constexpr int kMostPassed = 3;

    // Seats up to `most` parties at one table, from the front.
    std::vector<std::string> take(int seats, std::size_t most) {
        std::vector<std::string> seated;
        std::vector<Party> waiting;
        std::size_t passed = 0;  // how many of `waiting` had someone behind them sit down
        std::size_t i = 0;
        for (; i < parties_.size() && seated.size() < most; ++i) {
            Party& party = parties_[i];
            if (party.people <= seats) {
                seats -= party.people;
                seated.push_back(party.name);
                passed = waiting.size();
                continue;
            }
            if (party.passed >= kMostPassed) break;
            waiting.push_back(party);
        }
        for (std::size_t j = 0; j < passed; ++j) ++waiting[j].passed;
        waiting.insert(waiting.end(), parties_.begin() + static_cast<std::ptrdiff_t>(i), parties_.end());
        parties_ = std::move(waiting);
        return seated;
    }

    std::vector<Party>::iterator find(const std::string& name) {
        return std::find_if(parties_.begin(), parties_.end(), [&](const Party& party) { return party.name == name; });
    }

    std::vector<Party> parties_;
};
