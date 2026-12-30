#include <iostream>

#include "tip_jar.hpp"

int main() {
    TipJar jar;
    jar.add("ana", 500);
    jar.add("ana", 250);
    std::cout << "ana has " << jar.total("ana") << " cents\n";
}
