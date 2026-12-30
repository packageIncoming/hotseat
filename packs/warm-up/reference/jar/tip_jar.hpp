#pragma once

#include <map>
#include <string>

class TipJar {
public:
    void add(const std::string& who, int cents) {
        if (cents <= 0) return;
        totals_[who] += cents;
    }

    int total(const std::string& who) const {
        auto it = totals_.find(who);
        return it == totals_.end() ? -1 : it->second;
    }

private:
    std::map<std::string, int> totals_;
};
