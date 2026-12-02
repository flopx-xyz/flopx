import { test } from "node:test";
import { tests } from "./tests.js";

for (const [name, fn] of tests) test(name, fn);
