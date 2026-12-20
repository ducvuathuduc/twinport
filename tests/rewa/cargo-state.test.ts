import { expect, it } from "vitest";
import { rustRequiresFullSchedule } from "../../src/rewa/cargo-state.js";

it("ignores state names in strings and comments", () => {
  expect(rustRequiresFullSchedule(`/* static mut Mutex */ fn f() -> &'static str { "OnceCell thread_local!" }`, false)).toBe(false);
});

it.each([
  "static mut LAST: usize = 0;",
  "static LAST: Mutex<usize> = Mutex::new(0);",
  "static LAST: OnceCell<usize> = OnceCell::new();",
  "thread_local! { static LAST: Cell<usize> = Cell::new(0); }",
  "fn f() { let x = 1; let c = || x; }",
  "use crate::Scope::*;",
  "fn f() { feature_macro!(); }",
  "#[cfg(target_os = \"windows\")] fn f() {}",
  "extern \"C\" { fn f(); }",
  "fn broken( {",
])("keeps the full schedule for state or ambiguous syntax in %s", code => {
  expect(rustRequiresFullSchedule(code, false)).toBe(true);
});

it("only accepts module declarations when every module source is snapshotted", () => {
  expect(rustRequiresFullSchedule("mod nested;", false)).toBe(true);
  expect(rustRequiresFullSchedule("mod nested;", true)).toBe(false);
});
