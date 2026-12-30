#include <functional>
#include <iostream>
#include <map>
#include <string>

#include "../tip_jar.hpp"

namespace {

int failures = 0;

void expect(const std::string& what, int got, int want) {
    if (got == want) return;
    std::cout << what << ": expected " << want << ", got " << got << "\n";
    ++failures;
}

const std::map<std::string, std::function<void()>> cases = {
    {"one_person", [] {
         TipJar jar;
         jar.add("ana", 500);
         jar.add("ana", 250);
         expect("ana after 500 and 250", jar.total("ana"), 750);
     }},
    {"two_people", [] {
         TipJar jar;
         jar.add("ana", 500);
         jar.add("bo", 100);
         jar.add("ana", 1);
         expect("ana after 500 and 1", jar.total("ana"), 501);
         expect("bo after 100", jar.total("bo"), 100);
     }},
    {"ignores_negative", [] {
         TipJar jar;
         jar.add("ana", 500);
         jar.add("ana", -100);
         expect("ana after 500 and an ignored -100", jar.total("ana"), 500);
     }},
    {"missing_person", [] {
         TipJar jar;
         jar.add("ana", 500);
         expect("someone who never got a tip", jar.total("bo"), -1);
         expect("the same person asked again", jar.total("bo"), -1);
     }},
    {"refund", [] {
         TipJar jar;
         jar.add("ana", 500);
         jar.add("ana", -200);
         expect("ana after 500 and a refund of 200", jar.total("ana"), 300);
     }},
    {"refund_too_large", [] {
         TipJar jar;
         jar.add("ana", 300);
         jar.add("ana", -500);
         expect("ana after 300 and a refund of 500", jar.total("ana"), 0);
         jar.add("ana", 100);
         expect("ana after 100 more", jar.total("ana"), 100);
     }},
    {"refund_stranger", [] {
         TipJar jar;
         jar.add("bo", -100);
         expect("bo after only a refund", jar.total("bo"), -1);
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
