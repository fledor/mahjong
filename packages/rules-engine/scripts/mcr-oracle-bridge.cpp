#include "fan_calculator.h"
#include "stringify.h"
#include <iostream>
#include <string>
int main() {
  std::string text;
  int flags, prevailing, seat;
  while (std::cin >> text >> flags >> prevailing >> seat) {
    mahjong::calculate_param_t param{};
    auto err = mahjong::parse_hand_tiles(text.c_str(), text.size(), &param.hand_tiles, &param.win_tile);
    param.win_flag = flags;
    param.prevalent_wind = static_cast<mahjong::wind_t>(prevailing);
    param.seat_wind = static_cast<mahjong::wind_t>(seat);
    mahjong::fan_table_t table{};
    int points = err ? -100 : mahjong::calculate_fan(&param, &table);
    std::cout << points;
    for (int i = 1; i < mahjong::FAN_TABLE_SIZE; i++) if (table[i]) std::cout << " " << i << ":" << table[i];
    std::cout << std::endl;
  }
}
