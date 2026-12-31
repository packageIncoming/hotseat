#pragma once

#include <string>
#include <vector>

class WaitingList {
public:
    void join(const std::string& name, int people) {
        parties_.push_back({name, people, 0});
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

private:
    struct Party {
        std::string name;
        int people;
        int passed;
    };

    static constexpr int kMostPassed = 3;

    std::vector<Party> parties_;
};
