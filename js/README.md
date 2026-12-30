# js

A JavaScript engine in Blood: lexer, parser, scope analysis, bytecode compiler, register VM, mark-sweep heap and the built-in objects. Regular expressions, number text and Unicode tables are in `regex*.blood`, `number*.blood` and `unicode*.blood`.

Everything is in `namespace js`. The signatures below are fixed. New functions may be added, these will not change.

## Values

```
js.Value                      // @derive(Copy, Eq), 64 bits, NaN-boxed
Value.undefined() -> Value    Value.null() -> Value    Value.of_bool(b: bool) -> Value    Value.num(x: f64) -> Value
v.is_undefined() v.is_null() v.is_nullish() v.is_bool() v.is_number() v.is_string() v.is_object() v.is_symbol() -> bool
v.as_num() -> f64             // the number; only valid when is_number()
v.as_bool() -> bool           // the boolean; only valid when is_bool()
```

A `Value` that holds a string, object or symbol is a handle into the heap of its `Vm`. It stays valid while it is reachable from JS or rooted (see "Keeping values alive").

## The VM

```
js.Vm<H>                                  // H is the embedder's data, reached as vm.host
Vm.create<H>(move host: H) -> Vm<H>       // with all built-ins and the global object
vm.host: H                                // pub field
vm.run(src: str, file: str) -> Value fails { js.JsError }     // runs a classic script, returns the completion value
vm.global(name: str) -> Value             // undefined when missing
vm.set_global(name: str, v: Value)
vm.global_object() -> Value
vm.call(f: Value, this: Value, args: [Value]) -> Value fails { js.JsError }
vm.construct(f: Value, args: [Value]) -> Value fails { js.JsError }
vm.run_microtasks() fails { js.JsError }  // runs the microtask queue until empty
vm.gc()                                   // full collection; only call it at top level, not from a native
```

`js.JsError { message: str, value: Value }`. `message` is the uncaught error as text, like `TypeError: x is not a function\n    at draw (map-engine.js:120:14)`. The first line is `name: message` as `String(e)` gives it, then one `at` line per frame with file:line:column (1-based).

## Natives

```
// the type of every native function, getter and setter; `this` and `args` are taken by move
// (Blood's borrow checker cannot see through a stored fn pointer otherwise)
fn(mut Vm<H>, move Value, move js.Args) -> Value
// a native is written as
fn my_native(mut vm: js.Vm<Host>, move this: js.Value, move args: js.Args) -> js.Value { ... }

js.Args                                   // @derive(Copy): where the arguments lie on the VM stack, no allocation
args.len() -> u64
vm.arg(args, i: u64) -> Value             // undefined past the end
vm.arg_f64(args, i: u64) -> f64           // ToNumber, no allocation for numbers; NaN past the end
vm.arg_i32(args, i: u64) -> i32           // ToInt32
vm.arg_bool(args, i: u64) -> bool         // ToBoolean
vm.arg_str(args, i: u64) -> str           // ToString as UTF-8 (allocates)

vm.new_function(name: str, length: u64, f: fn(mut Vm<H>, move Value, move Args) -> Value) -> Value
vm.new_class(name: str, length: u64, ctor: fn(mut Vm<H>, move Value, move Args) -> Value) -> Value
    // a constructor; `new C(..)` calls ctor with `this` = a new object whose prototype is C.prototype.
    // The result is `this`, or what ctor returns if that is an object. Calling C without new also calls ctor, with this = undefined.
vm.prototype_of_class(c: Value) -> Value  // C.prototype
vm.define_method(obj: Value, name: str, length: u64, f: fn(mut Vm<H>, move Value, move Args) -> Value)
vm.define_accessor(obj: Value, name: str, get: fn(mut Vm<H>, move Value, move Args) -> Value, set: fn(mut Vm<H>, move Value, move Args) -> Value)
    // the setter gets the new value as vm.arg(args, 0); its result is ignored
vm.define_getter(obj: Value, name: str, get: fn(mut Vm<H>, move Value, move Args) -> Value)    // read-only accessor
```

A native throws by returning what these return; the VM sees the pending exception after the native returns:

```
vm.throw_error(kind: js.ErrorKind, msg: str) -> Value    // ErrorKind: Error, Type, Range, Reference, Syntax
vm.throw_value(v: Value) -> Value
vm.has_exception() -> bool                               // true after a throw, or after a failed nested vm.call
```

Inside a native, `vm.call` and `vm.construct` may run JS. If that JS throws, they fail with `JsError`; to let the exception go on to the JS caller, return `vm.throw_value(e.value)`.

## Objects and host tags

Every object carries a `u64` tag for the host, 0 when unset.

```
vm.new_object() -> Value                         // prototype Object.prototype
vm.new_object_with_proto(proto: Value) -> Value  // proto may be null
vm.set_tag(obj: Value, tag: u64)
vm.tag(v: Value) -> u64                          // 0 for untagged objects and for non-objects
vm.get(obj: Value, key: str) -> Value fails { js.JsError }        // [[Get]] with getters and the prototype chain
vm.set(obj: Value, key: str, v: Value) fails { js.JsError }
vm.get_index(obj: Value, i: u64) -> Value fails { js.JsError }
vm.set_index(obj: Value, i: u64, v: Value) fails { js.JsError }
vm.has(obj: Value, key: str) -> bool
vm.keys(obj: Value) -> Vec<str>                  // Object.keys order
vm.is_callable(v: Value) -> bool
vm.is_array(v: Value) -> bool
vm.new_array() -> Value
vm.array_push(a: Value, v: Value)
vm.array_len(a: Value) -> u64                    // 0 for non-arrays
vm.array_get(a: Value, i: u64) -> Value          // own element, undefined when missing
```

Faster keys for hot paths: `vm.atom(name: str) -> js.Atom` once, then `vm.get_atom(obj, a)`, `vm.set_atom(obj, a, v)`, both `fails { js.JsError }`.

## Strings and conversion

```
vm.new_string(s: str) -> Value
vm.new_string_utf16(units: [u16]) -> Value
vm.string_units(v: Value) -> view [u16]          // the units of a string value; empty for non-strings
vm.to_str(v: Value) -> str                        // ToString as UTF-8; objects use their toString if it is the built-in one, else "[object]"
vm.to_number(v: Value) -> f64                     // ToNumber without calling JS (objects give NaN unless Date)
vm.type_of(v: Value) -> str                       // as the typeof operator
vm.describe(v: Value) -> str                      // for debugging: like node's console.log of one value, depth 2
```

## Keeping values alive

The collector runs only between bytecode instructions when no native is running, and on `vm.gc()`. A native may keep `Value`s in Blood locals for its whole run, also across `vm.call`. Values that the host keeps after a native returns, or between top-level calls, must be rooted:

```
vm.root(v: Value) -> js.Root     // @derive(Copy)
vm.rooted(r: Root) -> Value
vm.unroot(r: Root)
```

Globals and everything reachable from them are always alive.

```
vm.take_freed_tags() -> Vec<u64>  // the non-zero tags of objects swept since the last call
```

One `Vm` per thread. A `Vm` uses no global state, so several may run on different threads.

## Not supported

Reported by name as a `SyntaxError` or `TypeError` when met: modules (`import`, `export`), `eval`, `new Function` (also the GeneratorFunction, AsyncFunction and AsyncGeneratorFunction constructors), `with`, Proxy, BigInt, `SharedArrayBuffer`, `Atomics`, tail calls, `yield*` in async generators. WeakMap, WeakSet and WeakRef hold their keys strongly. Dates use UTC as the local time zone; there is no Intl.

## Programs

`js/run.blood` is a command line program: `run a.js b.js ...` runs the files in one VM with `print(...)` and `console.log(...)` writing to stdout, then runs the microtasks and the timers. `setTimeout`, `setInterval` and `performance.now()` follow a virtual clock that jumps to the next timer; `performance.clock()` reads the real clock in ms. With `JS_DUMP=DIR` set it writes the bytecode to `DIR` (`code.bin`, `funcs.txt`, `consts.txt`).

`vm.run_timers()` runs the timers of `run.blood`'s host. `js/bench.blood` (`js.bench.main ASSETS_DIR JS_DIR`) times loops, map-engine draws and GSAP seeks. `js/prof.blood` counts bytecodes per function and time per native when its `VM_PROF` and `VM_PROF_OPS` constants are switched on (off, they compile away).
