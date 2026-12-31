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
        for (std::size_t i = 0; i < parties_.size(); ++i) {
            if (parties_[i].people <= seats) {
                std::string name = parties_[i].name;
                for (std::size_t j = 0; j < i; ++j) ++parties_[j].passed;
                parties_.erase(parties_.begin() + static_cast<std::ptrdiff_t>(i));
                return name;
            }
            if (parties_[i].passed >= kMostPassed) return "";
        }
        return "";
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

    std::vector<Party>::iterator find(const std::string& name) {
        return std::find_if(parties_.begin(), parties_.end(), [&](const Party& party) { return party.name == name; });
    }

    std::vector<Party> parties_;
};
