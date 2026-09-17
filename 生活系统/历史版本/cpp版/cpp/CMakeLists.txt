cmake_minimum_required(VERSION 3.15)
project(life_system CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

add_compile_options(-Wall -Wextra)

include_directories(${CMAKE_SOURCE_DIR}/src ${CMAKE_SOURCE_DIR}/third_party)

# 主程序
file(GLOB CORE_SRC ${CMAKE_SOURCE_DIR}/src/core/*.cpp)
file(GLOB UI_SRC   ${CMAKE_SOURCE_DIR}/src/ui/*.cpp)
file(GLOB UTIL_SRC ${CMAKE_SOURCE_DIR}/src/util/*.cpp)

add_executable(life_system
  ${CORE_SRC} ${UI_SRC} ${UTIL_SRC}
  ${CMAKE_SOURCE_DIR}/src/app.cpp
  ${CMAKE_SOURCE_DIR}/src/main.cpp
)

if(WIN32)
  target_compile_definitions(life_system PRIVATE _WIN32_WINNT=0x0601 NOMINMAX)
endif()

# 测试
enable_testing()
file(GLOB TEST_SRC ${CMAKE_SOURCE_DIR}/tests/*.cpp)
foreach(test_file ${TEST_SRC})
  get_filename_component(test_name ${test_file} NAME_WE)
  add_executable(${test_name} ${test_file} ${CORE_SRC} ${UTIL_SRC})
  target_compile_definitions(${test_name} PRIVATE _WIN32_WINNT=0x0601 NOMINMAX)
  # Release 默认定义 NDEBUG 会剔除 assert，测试必须保留断言
  target_compile_options(${test_name} PRIVATE -UNDEBUG)
  add_test(NAME ${test_name} COMMAND ${test_name})
endforeach()
